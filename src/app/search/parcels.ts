import type { FeatureCollection, Position } from 'geojson';

export interface ParcelOption { id: string; numero: string; lat: number; lng: number }

function flatten(coords: unknown, out: Position[] = []): Position[] {
  if (Array.isArray(coords) && typeof coords[0] === 'number') out.push(coords as Position);
  else if (Array.isArray(coords)) for (const c of coords) flatten(c, out);
  return out;
}

/** Parcels of a cadastral section, sorted by number, each with the centre of its bounding box. */
export function parcelsOfSection(fc: FeatureCollection | null, section: string): ParcelOption[] {
  const list: ParcelOption[] = [];
  for (const f of fc?.features ?? []) {
    const id = f.properties?.id as string | undefined;
    if (!id?.startsWith(section) || !f.geometry || !('coordinates' in f.geometry)) continue;
    const points = flatten(f.geometry.coordinates);
    if (!points.length) continue;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    list.push({
      id,
      numero: String(f.properties?.numero ?? id.slice(10)),
      lat: (Math.min(...ys) + Math.max(...ys)) / 2,
      lng: (Math.min(...xs) + Math.max(...xs)) / 2,
    });
  }
  return list.sort((a, b) => Number(a.numero) - Number(b.numero) || a.id.localeCompare(b.id));
}
