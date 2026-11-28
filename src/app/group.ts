import { levelOfCode, type Level } from './codes';
import type { Mutation } from './panel/sales';

/** A property is the selected (main) parcel plus a group of other parcels of its commune. */
export const MAX_GROUP = 60;

export function cleanGroup(ids: string[], main: string): string[] {
  const ok = ids.filter((id) => id !== main && levelOfCode(id) === 'parcelle' && id.slice(0, 5) === main.slice(0, 5));
  return [...new Set(ok)].slice(0, MAX_GROUP);
}

/** Adds a parcel to the group, or removes it when it is already there. */
export function toggle(group: string[], main: string, id: string): string[] {
  if (id === main) return group;
  return group.includes(id) ? group.filter((g) => g !== id) : cleanGroup([...group, id], main);
}

/**
 * The parcels sold with the main parcel in its most recent sale: evidence they go together.
 * Only that sale counts — an older joint sale may predate a split of the property.
 */
export function autoGroup(sales: Mutation[], main: string): { parcels: string[]; date: string } | null {
  const last = sales.filter((s) => s.parcels.includes(main)).sort((a, b) => b.date.localeCompare(a.date))[0];
  const parcels = last ? cleanGroup(last.parcels, main) : [];
  return parcels.length ? { parcels, date: last.date } : null;
}

/**
 * What the land-area field becomes when the property changes: the new total while the field is
 * empty or still holds the pre-filled value (null when the total is unknown), undefined to leave
 * a value the user typed.
 */
export function followArea(field: number | null, prefilled: number | null, area: number | null): number | null | undefined {
  if (field !== null && field !== prefilled) return undefined;
  return area === null && field === null ? undefined : area;
}

/** While grouping (Ctrl/Cmd or add mode) a click edits the property and never changes the selection. */
export function clickAction(grouping: boolean, selected: Level, target: Level): 'toggle' | 'ignore' | 'select' {
  if (!grouping || selected !== 'parcelle') return 'select';
  return target === 'parcelle' ? 'toggle' : 'ignore';
}

export function totalArea(areas: (number | null)[]): number | null {
  if (!areas.length || areas.some((a) => a === null)) return null;
  return areas.reduce<number>((sum, a) => sum + (a as number), 0);
}

/** Cadastral area (m²) of each parcel among the map features given, null when absent or unusable. */
export function areasOf(ids: string[], features: { properties: Record<string, unknown> }[]): (number | null)[] {
  const byId = new Map(features.map((f) => [f.properties.id, Number(f.properties.contenance)]));
  return ids.map((id) => {
    const area = byId.get(id);
    return area !== undefined && Number.isFinite(area) && area > 0 ? area : null;
  });
}
