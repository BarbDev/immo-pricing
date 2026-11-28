import { FILTRES, LEVELS, levelOfCode, type Filtre, type Level } from './codes';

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
}

export const DEFAULT_STATE: AppState = {
  onglet: 'carte', filtre: 'tous', level: 'fra', code: '', lat: null, lng: null, zoom: null,
};

function oneOf<T extends string>(list: T[], value: string | null, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

function num(value: string | null, min: number, max: number): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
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
  return parts.join('&');
}
