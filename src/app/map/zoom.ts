import { LEVELS, ancestors, depOfCommune, isAncestor, type Level, type Selection } from '../codes';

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

/** Deepest level that makes sense at a zoom; zooming out past it goes back up. Thresholds of the original site. */
export function maxLevelAt(zoom: number): Level {
  if (zoom < 8) return 'fra';
  if (zoom < 11) return 'departement';
  if (zoom < 14) return 'commune';
  return 'parcelle';
}

/** Level that zooming in to this zoom drills down to (a parcel is only ever chosen by hand). */
export function levelForZoom(zoom: number): Exclude<Level, 'parcelle'> {
  const max = maxLevelAt(zoom);
  return max === 'parcelle' ? 'section' : max;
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

export type ViewAction = 'none' | 'france' | 'zoomOut' | 'locate';

/**
 * What the map should do when the selection changes from outside it
 * (page load, breadcrumb, search, picker, table).
 * - first load: keep the view the URL carries, otherwise go to the selection;
 * - back up to an ancestor: zoom out if the map is deeper than that level;
 * - anything else: find the place and go there.
 */
export function viewAction(prev: Selection | null, next: Selection, zoom: number, hasUrlView: boolean): ViewAction {
  if (prev === null) return hasUrlView || next.level === 'fra' ? 'none' : 'locate';
  if (prev.level === next.level && prev.code === next.code) return 'none';
  if (isAncestor(next, prev)) {
    if (LEVELS.indexOf(maxLevelAt(zoom)) <= LEVELS.indexOf(next.level)) return 'none';
    return next.level === 'fra' ? 'france' : 'zoomOut';
  }
  return 'locate';
}
