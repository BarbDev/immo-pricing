import { FILTRES, LEVELS, levelOfCode, type Filtre, type Level } from './codes';
import type { Kind, LandNature } from './estimate/comparables';
import { cleanGroup } from './group';

export type Onglet = 'carte' | 'tableau' | 'sources';
export const ONGLETS: Onglet[] = ['carte', 'tableau', 'sources'];

export interface AppState {
  onglet: Onglet;
  filtre: Filtre;
  level: Level;
  code: string;
  lat: number | null;
  lng: number | null;
  zoom: number | null;
  /** Estimator inputs; only meaningful while a parcel is selected. */
  est: Kind | null;
  surf: number | null;
  terrain: number | null;
  nature: LandNature | null;
  pieces: number | null;
  dpe: string | null;
  /** Other parcels of the same property as the selected parcel. */
  avec: string[];
}

export type EstimatorFields = Pick<AppState, 'est' | 'surf' | 'terrain' | 'nature' | 'pieces' | 'dpe'>;
export const NO_ESTIMATE: EstimatorFields = { est: null, surf: null, terrain: null, nature: null, pieces: null, dpe: null };
export const MAX_LIVING_AREA = 2000;
export const MAX_LAND_AREA = 10_000_000;
const KINDS: Kind[] = ['maison', 'appartement', 'terrain'];
const NATURES: LandNature[] = ['batir', 'autre'];

export const DEFAULT_STATE: AppState = {
  onglet: 'carte', filtre: 'tous', level: 'fra', code: '', lat: null, lng: null, zoom: null, ...NO_ESTIMATE, avec: [],
};

function oneOf<T extends string>(list: T[], value: string | null, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

function num(value: string | null, min: number, max: number): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

const nullable = <T extends string>(list: T[], value: string | null): T | null =>
  (list.includes(value as T) ? (value as T) : null);

/** A number in ]0, max]. */
function positive(value: string | null, max: number): number | null {
  const n = num(value, 0, max);
  return n !== null && n > 0 ? n : null;
}

function parseEstimate(p: URLSearchParams): EstimatorFields {
  const pieces = positive(p.get('pieces'), 99);
  const dpe = p.get('dpe')?.toUpperCase() ?? '';
  return {
    est: nullable(KINDS, p.get('est')),
    surf: positive(p.get('surf'), MAX_LIVING_AREA),
    terrain: positive(p.get('terrain'), MAX_LAND_AREA),
    nature: nullable(NATURES, p.get('nature')),
    pieces: pieces !== null && Number.isInteger(pieces) ? pieces : null,
    dpe: /^[A-G]$/.test(dpe) ? dpe : null,
  };
}

export function parseQuery(search: string): AppState {
  const p = new URLSearchParams(search);
  const code = p.get('code') ?? '';
  const level = oneOf(LEVELS, p.get('level'), 'fra');
  const coherent = level !== 'fra' && levelOfCode(code) === level;
  // A view is only usable whole: a missing or impossible number drops all three.
  const view = { lat: num(p.get('lat'), -90, 90), lng: num(p.get('lng'), -180, 180), zoom: num(p.get('zoom'), 0, 24) };
  const whole = view.lat !== null && view.lng !== null && view.zoom !== null;
  return {
    onglet: oneOf(ONGLETS, p.get('onglet'), 'carte'),
    filtre: oneOf(FILTRES, p.get('filtre'), 'tous'),
    level: coherent ? level : 'fra',
    code: coherent ? code : '',
    ...(whole ? view : { lat: null, lng: null, zoom: null }),
    ...(coherent && level === 'parcelle' ? parseEstimate(p) : NO_ESTIMATE),
    avec: coherent && level === 'parcelle' ? cleanGroup((p.get('avec') ?? '').split(','), code) : [],
  };
}

const round = (v: number, digits: number) => String(Number(v.toFixed(digits)));

/** Same parameter names and order as the original site. No leading '?'. */
export function toQuery(s: AppState): string {
  const parts = [`onglet=${s.onglet}`, `filtre=${s.filtre}`];
  if (s.level !== 'fra') parts.push(`code=${encodeURIComponent(s.code)}`);
  parts.push(`level=${s.level}`);
  if (s.lat !== null) parts.push(`lat=${round(s.lat, 5)}`);
  if (s.lng !== null) parts.push(`lng=${round(s.lng, 5)}`);
  if (s.zoom !== null) parts.push(`zoom=${round(s.zoom, 2)}`);
  for (const key of ['est', 'surf', 'terrain', 'nature', 'pieces', 'dpe'] as const) {
    if (s[key] !== null) parts.push(`${key}=${s[key]}`);
  }
  if (s.avec.length) parts.push(`avec=${s.avec.join(',')}`);
  return parts.join('&');
}
