import { LEVELS, ancestors, depOfCommune, type Level } from '../codes';

const DENSE_DEPS = ['75', '92', '93', '94'];
const DENSE_COMMUNES = ['751', '132', '693']; // Paris, Marseille, Lyon arrondissements

function dense(code: string): boolean {
  return DENSE_DEPS.includes(depOfCommune(code)) || DENSE_COMMUNES.includes(code.slice(0, 3));
}

/** Zoom the map flies to when a level is selected (same values as the original site). */
export function flyZoom(level: Level, code: string): number {
  switch (level) {
    case 'fra': return 5;
    case 'departement': return DENSE_DEPS.includes(code) ? 10.8 : 9;
    case 'commune': return dense(code) ? 13.5 : 12;
    case 'section': return dense(code) ? 16 : 15;
    case 'parcelle': return 17;
  }
}

/** Deepest level that makes sense at a zoom; zooming out past it goes back up. */
export function maxLevelAt(zoom: number): Level {
  if (zoom < 7.5) return 'fra';
  if (zoom < 10.5) return 'departement';
  if (zoom < 13) return 'commune';
  return 'parcelle';
}

/** The ancestor selection to fall back to at this zoom, or null to stay. */
export function demote(level: Level, code: string, zoom: number): { level: Level; code: string } | null {
  const max = maxLevelAt(zoom);
  if (LEVELS.indexOf(level) <= LEVELS.indexOf(max)) return null;
  const a = ancestors(level, code);
  if (max === 'fra') return { level: 'fra', code: '' };
  if (max === 'departement') return { level: 'departement', code: a.dep! };
  return { level: 'commune', code: a.commune! };
}
