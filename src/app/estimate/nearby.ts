import type { FeatureCollection } from 'geojson';

export interface Point { lat: number; lng: number }

const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export function distanceM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function vertices(coords: unknown, out: Point[] = []): Point[] {
  if (Array.isArray(coords) && typeof coords[0] === 'number') out.push({ lng: coords[0], lat: coords[1] as number });
  else if (Array.isArray(coords)) for (const c of coords) vertices(c, out);
  return out;
}

/**
 * Sections to search for comparables: the parcel's own section first, then the
 * other sections that have sales (`known`), nearest outline first. Without
 * outlines only the own section is returned.
 */
export function sectionsByDistance(outlines: FeatureCollection | null, origin: Point, own: string, known: string[]): string[] {
  if (!outlines) return [own];
  const others: { id: string; distance: number }[] = [];
  for (const f of outlines.features) {
    const id = f.properties?.id as string | undefined;
    if (!id || id === own || !known.includes(id) || !f.geometry || !('coordinates' in f.geometry)) continue;
    const points = vertices(f.geometry.coordinates);
    if (points.length) others.push({ id, distance: Math.min(...points.map((p) => distanceM(origin, p))) });
  }
  return [own, ...others.sort((a, b) => a.distance - b.distance).map((s) => s.id)];
}
