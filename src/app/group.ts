import { levelOfCode } from './codes';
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

/** The parcels sold with the main parcel in its most recent joint sale: evidence they go together. */
export function autoGroup(sales: Mutation[], main: string): { parcels: string[]; date: string } | null {
  const joint = sales
    .filter((s) => s.parcels.includes(main))
    .map((s) => ({ parcels: cleanGroup(s.parcels, main), date: s.date }))
    .filter((s) => s.parcels.length)
    .sort((a, b) => b.date.localeCompare(a.date));
  return joint[0] ?? null;
}

export function totalArea(areas: (number | null)[]): number | null {
  if (!areas.length || areas.some((a) => a === null)) return null;
  return areas.reduce<number>((sum, a) => sum + (a as number), 0);
}
