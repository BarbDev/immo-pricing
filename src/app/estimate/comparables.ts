import type { Sale } from '../api';
import { distanceM, type Point } from './nearby';

export type Kind = 'maison' | 'appartement' | 'terrain';
export type LandNature = 'batir' | 'autre';

/** A past sale of a single property, usable to compare prices per m². */
export interface Comparable {
  id: string;
  date: string;
  price: number;
  kind: Kind;
  /** Living area; for land, the total area sold. */
  surface: number;
  rooms: number | null;
  /** Total land area sold with it, null when none. */
  land: number | null;
  nature: LandNature | null;
  /** Parcel carrying the home; first parcel for land. */
  parcel: string;
  /** Every parcel of the sale. */
  parcels: string[];
  lat: number | null;
  lng: number | null;
}
export interface Ranked extends Comparable { distance: number | null }

const BUILDING_LAND = 'terrains à bâtir';
const HOME_TYPE: Record<string, Kind> = { Maison: 'maison', Appartement: 'appartement' };
export const MIN_COMPARABLES = 5;
export const MAX_COMPARABLES = 30;

function distinct<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function toComparable(rows: Sale[], kind: Kind): Comparable | null {
  const first = rows[0];
  const price = num(first.valeur_fonciere);
  if (first.nature_mutation !== 'Vente' || price === null || price <= 0) return null;

  const landRows = distinct(
    rows.filter((r) => (num(r.surface_terrain) ?? 0) > 0),
    (r) => `${r.id_parcelle}|${r.nature_culture}|${r.surface_terrain}`,
  );
  const landArea = landRows.reduce((sum, r) => sum + r.surface_terrain!, 0);
  const located = (r: Sale | undefined) => ({ lat: num(r?.latitude), lng: num(r?.longitude) });
  const base = { id: first.id_mutation, date: first.date_mutation, price, parcels: [...new Set(rows.map((r) => r.id_parcelle))] };

  if (kind === 'terrain') {
    if (rows.some((r) => r.type_local) || landArea <= 0) return null;
    const building = landRows.filter((r) => r.nature_culture === BUILDING_LAND).length;
    if (building !== 0 && building !== landRows.length) return null; // mixed natures: no single price per m²
    return {
      ...base, kind, surface: landArea, rooms: null, land: landArea,
      nature: building ? 'batir' : 'autre', parcel: first.id_parcelle,
      ...located(rows.find((r) => num(r.latitude) !== null)),
    };
  }

  if (rows.some((r) => r.type_local?.startsWith('Local'))) return null;
  const homes = distinct(
    rows.filter((r) => r.type_local && HOME_TYPE[r.type_local]),
    (r) => `${r.id_parcelle}|${r.type_local}|${r.surface_reelle_bati}|${r.nombre_pieces_principales}|${r.lot1_numero}`,
  );
  if (homes.length !== 1) return null;
  const home = homes[0];
  const surface = num(home.surface_reelle_bati);
  if (HOME_TYPE[home.type_local!] !== kind || surface === null || surface <= 0) return null;
  // A flat sold together with land elsewhere is not a flat-only price.
  if (kind === 'appartement' && landRows.some((r) => r.id_parcelle !== home.id_parcelle)) return null;
  return {
    ...base, kind, surface, rooms: num(home.nombre_pieces_principales) || null,
    land: landArea > 0 ? landArea : null, nature: null, parcel: home.id_parcelle, ...located(home),
  };
}

/** Sales of exactly one property of the given kind. The API repeats rows; each sale counts once. */
export function cleanSales(rows: Sale[], kind: Kind): Comparable[] {
  const bySale = new Map<string, Sale[]>();
  for (const r of distinct(rows, (x) => JSON.stringify(x))) {
    const list = bySale.get(r.id_mutation);
    if (list) list.push(r);
    else bySale.set(r.id_mutation, [r]);
  }
  return [...bySale.values()].flatMap((group) => toComparable(group, kind) ?? []);
}

/** Similar size: within 30 % of the surface, widened to 50 % when fewer than five remain. */
export function bySize(list: Comparable[], surface: number): { items: Comparable[]; widened: boolean } {
  const within = (tolerance: number) =>
    list.filter((c) => c.surface >= surface * (1 - tolerance) - 1e-9 && c.surface <= surface * (1 + tolerance) + 1e-9);
  const close = within(0.3);
  return close.length >= MIN_COMPARABLES ? { items: close, widened: false } : { items: within(0.5), widened: true };
}

/** Nearest first, then most recent; sales without a position come last. */
export function rank(list: Comparable[], origin: Point, limit = MAX_COMPARABLES): Ranked[] {
  return list
    .map((c): Ranked => ({
      ...c,
      distance: c.lat !== null && c.lng !== null ? Math.round(distanceM(origin, { lat: c.lat, lng: c.lng })) : null,
    }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || b.date.localeCompare(a.date))
    .slice(0, limit);
}

/**
 * Past sales of the selected house or plot (any parcel of the property) are the thing being judged, not
 * evidence. A flat's parcel is its whole building, so its sales stay comparables.
 */
export function splitOwn<T extends Comparable>(list: T[], property: string[], kind: Kind): { own: T[]; others: T[] } {
  if (kind === 'appartement') return { own: [], others: list };
  const mine = (c: T) => (kind === 'terrain' ? c.parcels.some((p) => property.includes(p)) : property.includes(c.parcel));
  return { own: list.filter(mine), others: list.filter((c) => !mine(c)) };
}

const CLASSES = 'ABCDEFG';

/** Comparables whose building has an energy class within one letter of the target. */
export function byRating<T extends Comparable>(list: T[], classes: Record<string, string[]>, target: string): T[] {
  const t = CLASSES.indexOf(target);
  return list.filter((c) => (classes[c.parcel] ?? []).some((k) => CLASSES.includes(k) && Math.abs(CLASSES.indexOf(k) - t) <= 1));
}
