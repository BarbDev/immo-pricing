// Every remote call of the app lives here, so the data source can later be
// swapped (for a proxy, a cache, our own API) without touching the UI.
import type { FeatureCollection } from 'geojson';
import { depOfCommune, levelOfCode, sectionPath, type Level } from './codes';
import { vertices } from './estimate/nearby';

const DVF = 'https://dvf-api.data.gouv.fr';
const GEO = 'https://geo.api.gouv.fr';
const GEOPF = 'https://data.geopf.fr/geocodage';
const CADASTRE = 'https://cadastre.data.gouv.fr/bundler/cadastre-etalab';
const TIMEOUT_MS = 20_000;

/** One row of price statistics. Counts and medians (€/m²) may be null. */
export interface Stat {
  c: string; n: string; p: string; d?: string;
  m: number | null; a: number | null; l: number | null; am: number | null;
  m_m: number | null; m_a: number | null; m_l: number | null; m_am: number | null;
}
export interface Bins { xaxis: [number, number][] | null; yaxis: number[] | null }
export interface Distribution {
  code_geo: string; appartement: Bins; maison: Bins; apt_maison: Bins; local: Bins;
}
export interface Sale {
  id_mutation: string; date_mutation: string; nature_mutation: string;
  valeur_fonciere: number | null;
  adresse_numero: number | null; adresse_suffixe: string | null; adresse_nom_voie: string | null;
  code_postal: string | null; nom_commune: string; id_parcelle: string;
  type_local: string | null; surface_reelle_bati: number | null;
  nombre_pieces_principales: number | null;
  surface_terrain: number | null; nature_culture: string | null;
  [k: string]: unknown;
}
export interface DpeCopro { dpe: Record<string, unknown>[]; copro: Record<string, unknown>[] }
export interface Place {
  label: string;
  kind: 'adresse' | 'commune' | 'departement' | 'parcelle';
  level: Level; code: string; lat: number | null; lng: number | null;
}
export type TableKey = 'dep' | 'com' | 'section' | 'parcelle';

const cache = new Map<string, Promise<unknown>>();
export function clearCache() { cache.clear(); }

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** GET JSON, cached by URL. Resolves null on any failure; failures are not cached. */
export function getJson<T>(url: string): Promise<T | null> {
  const hit = cache.get(url);
  if (hit) return hit as Promise<T | null>;
  const request = fetchJson<T>(url);
  cache.set(url, request);
  request.then((value) => { if (value === null) cache.delete(url); });
  return request;
}

/**
 * Wraps an async function so that only the most recent call delivers its
 * result; earlier calls resolve undefined. Use for selection-driven loads.
 */
export function latest<A extends unknown[], T>(fn: (...a: A) => Promise<T>): (...a: A) => Promise<T | undefined> {
  let ticket = 0;
  return async (...args: A) => {
    const mine = ++ticket;
    const value = await fn(...args);
    return mine === ticket ? value : undefined;
  };
}

async function rows<T>(url: string): Promise<T[] | null> {
  const body = await getJson<{ data?: unknown }>(url);
  return body && Array.isArray(body.data) ? (body.data as T[]) : null;
}

export function series(level: Level, code: string): Promise<Stat[] | null> {
  switch (level) {
    case 'fra': return rows(`${DVF}/nation/mois`);
    case 'departement': return rows(`${DVF}/departement/${code}`);
    case 'commune': return rows(`${DVF}/commune/${code}`);
    default: return rows(`${DVF}/section/${code.slice(0, 10)}`);
  }
}

export function children(level: Level, code: string): Promise<Stat[] | null> {
  switch (level) {
    case 'fra': return rows(`${DVF}/epci`);
    case 'departement': return rows(`${DVF}/departement/${code}/communes`);
    case 'commune': return rows(`${DVF}/commune/${code}/sections`);
    default: return Promise.resolve(null);
  }
}

export const nation = (): Promise<Stat[] | null> => rows(`${DVF}/nation`);
export const departements = (): Promise<Stat[] | null> => rows(`${DVF}/departement`);

export function distribution(level: Level, code: string): Promise<Distribution | null> {
  const geo = level === 'fra' ? 'nation' : level === 'parcelle' ? code.slice(0, 10) : code;
  return getJson(`${DVF}/distribution/${geo}`);
}

export function sectionSales(sectionOrParcel: string): Promise<Sale[] | null> {
  const { insee, section5 } = sectionPath(sectionOrParcel);
  return rows(`${DVF}/mutations/${insee}/${section5}`);
}

export async function dpeCopro(parcel: string): Promise<DpeCopro | null> {
  const body = await getJson<{ data?: Partial<DpeCopro> }>(`${DVF}/dpe-copro/${parcel}`);
  if (!body?.data) return null;
  return { dpe: body.data.dpe ?? [], copro: body.data.copro ?? [] };
}

export function salesPage(key: TableKey, code: string, page: number): Promise<Sale[] | null> {
  return rows(`${DVF}/dvf?${key}=${code}&page=${page}`);
}

export function csvUrl(key: TableKey, code: string): string {
  return `${DVF}/dvf/csv/?${key}=${code}`;
}

interface GeopfFeature {
  geometry?: { coordinates?: [number, number] };
  properties: Record<string, string | undefined>;
}

// Paris, Lyon and Marseille as whole communes do not exist in DVF (it uses
// arrondissements), so they resolve to their département.
const PLM: Record<string, string> = { '75056': '75', '69123': '69', '13055': '13' };

function placeOf(f: GeopfFeature): Place | null {
  const p = f.properties;
  const [lng, lat] = f.geometry?.coordinates ?? [null, null];
  if (!p.citycode || !p.label || levelOfCode(p.citycode) !== 'commune') return null;
  if (p.type === 'municipality') {
    const plm = PLM[p.citycode];
    return plm
      ? { label: `${p.label} (${plm})`, kind: 'commune', level: 'departement', code: plm, lat, lng }
      : { label: `${p.label} (${depOfCommune(p.citycode)})`, kind: 'commune', level: 'commune', code: p.citycode, lat, lng };
  }
  if (PLM[p.citycode]) return null;
  return { label: p.label, kind: 'adresse', level: 'commune', code: p.citycode, lat, lng };
}

export async function searchPlaces(q: string): Promise<Place[]> {
  const text = q.trim();
  if (!text) return [];
  const asParcel = text.toUpperCase();
  if (levelOfCode(asParcel) === 'parcelle') {
    const found = await getJson<{ features?: GeopfFeature[] }>(
      `${GEOPF}/search?index=parcel&q=${encodeURIComponent(asParcel)}&limit=1`);
    return (found?.features ?? []).flatMap((f): Place[] => {
      const [lng, lat] = f.geometry?.coordinates ?? [null, null];
      const id = f.properties.id;
      if (!id || levelOfCode(id) !== 'parcelle') return [];
      const city = f.properties.city ? ` — ${f.properties.city}` : '';
      return [{ label: `Parcelle ${id}${city}`, kind: 'parcelle', level: 'parcelle', code: id, lat, lng }];
    });
  }
  const enc = encodeURIComponent(text);
  const [addresses, deps] = await Promise.all([
    getJson<{ features?: GeopfFeature[] }>(`${GEOPF}/search/?q=${enc}&limit=6`),
    getJson<{ nom: string; code: string }[]>(`${GEO}/departements?nom=${enc}&fields=nom,code&limit=2`),
  ]);
  const depPlaces: Place[] = (Array.isArray(deps) ? deps : []).filter((d) => levelOfCode(d.code) === 'departement').map((d) => ({
    label: `${d.nom} (${d.code})`, kind: 'departement', level: 'departement', code: d.code, lat: null, lng: null,
  }));
  const found = (addresses?.features ?? []).flatMap((f) => placeOf(f) ?? []);
  return [
    ...depPlaces,
    ...found.filter((p) => p.kind === 'commune'),
    ...found.filter((p) => p.kind === 'adresse'),
  ];
}

export async function communeAt(lat: number, lng: number): Promise<{ code: string; nom: string; dep: string } | null> {
  const list = await getJson<{ nom: string; code: string; codeDepartement: string }[]>(
    `${GEO}/communes?lat=${lat}&lon=${lng}&fields=nom,code,codeDepartement`);
  const hit = Array.isArray(list) ? list[0] : undefined;
  return hit ? { code: hit.code, nom: hit.nom, dep: hit.codeDepartement } : null;
}

export function communesOf(dep: string): Promise<{ code: string; nom: string }[] | null> {
  return getJson(`${GEO}/departements/${dep}/communes?fields=nom,code`);
}

/** Sections or parcels of a commune. Not cached: a city's parcel list is tens of megabytes. */
export function cadastreList(commune: string, kind: 'sections' | 'parcelles'): Promise<FeatureCollection | null> {
  return fetchJson(`${CADASTRE}/communes/${commune}/geojson/${kind}`);
}

async function communeCentre(insee: string): Promise<{ lat: number; lng: number } | null> {
  const body = await getJson<{ centre?: { coordinates?: [number, number] } }>(`${GEO}/communes/${insee}?fields=centre`);
  const c = body?.centre?.coordinates;
  return c ? { lat: c[1], lng: c[0] } : null;
}

/** Exact position of a parcel from the geocoder's parcel index, or null. Never a fallback. */
export async function parcelPoint(parcel: string): Promise<{ lat: number; lng: number } | null> {
  const found = await getJson<{ features?: GeopfFeature[] }>(`${GEOPF}/search?index=parcel&q=${parcel}&limit=1`);
  const hit = found?.features?.find((f) => f.properties.id === parcel)?.geometry?.coordinates;
  return hit ? { lat: hit[1], lng: hit[0] } : null;
}

/** Centre of the bounding box of a section's cadastre outline, or null. */
async function sectionCentre(section: string): Promise<{ lat: number; lng: number } | null> {
  const outline = (await cadastreList(section.slice(0, 5), 'sections'))?.features.find((f) => f.properties?.id === section);
  const points = outline?.geometry && 'coordinates' in outline.geometry ? vertices(outline.geometry.coordinates) : [];
  if (!points.length) return null;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
}

/** Where one of the parcel's own sales was recorded, or null. */
async function saleCoordinates(parcel: string): Promise<{ lat: number; lng: number } | null> {
  const sale = (await sectionSales(parcel))?.find((r) =>
    r.id_parcelle === parcel && typeof r.latitude === 'number' && typeof r.longitude === 'number');
  return sale ? { lat: sale.latitude as number, lng: sale.longitude as number } : null;
}

/**
 * A point to centre the map on the given selection. `exact` is false when a section or a
 * parcel could not be placed and the point is only the centre of its commune.
 */
export async function locate(level: Level, code: string): Promise<{ lat: number; lng: number; exact: boolean } | null> {
  if (level === 'fra') return null;
  let point: { lat: number; lng: number } | null = null;
  if (level === 'departement') {
    const dep = await getJson<{ chefLieu?: string }>(`${GEO}/departements/${code}?fields=chefLieu`);
    point = dep?.chefLieu ? await communeCentre(dep.chefLieu) : null;
  } else if (level === 'commune') {
    point = await communeCentre(code);
  } else if (level === 'section') {
    point = await sectionCentre(code);
  } else {
    point = await parcelPoint(code) ?? await saleCoordinates(code);
  }
  if (point) return { ...point, exact: true };
  if (level === 'section' || level === 'parcelle') {
    const centre = await communeCentre(code.slice(0, 5));
    return centre && { ...centre, exact: false };
  }
  return null;
}

const DPE_PARALLEL = 4;

/**
 * Energy classes of the buildings on each parcel. There is no bulk endpoint,
 * so parcels are asked one by one, a few at a time; `onResult` is called as
 * each answer arrives (an empty list when unknown or on failure).
 */
export async function dpeClasses(parcels: string[], onResult: (parcel: string, classes: string[]) => void): Promise<void> {
  const queue = [...new Set(parcels)];
  const worker = async () => {
    for (let parcel = queue.shift(); parcel !== undefined; parcel = queue.shift()) {
      const data = await dpeCopro(parcel);
      const classes = (data?.dpe ?? []).map((d) => d.classe_bilan_dpe).filter((c): c is string => typeof c === 'string');
      onResult(parcel, [...new Set(classes)].sort());
    }
  };
  await Promise.all(Array.from({ length: DPE_PARALLEL }, worker));
}
