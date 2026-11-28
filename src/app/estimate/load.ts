import type { FeatureCollection } from 'geojson';
import type { Sale } from '../api';
import { bySize, cleanSales, rank, splitOwn, type Ranked } from './comparables';
import type { Inputs } from './inputs';
import { sectionsByDistance, type Point } from './nearby';

/** The remote data the search needs, injected so the search can be tested without the network. */
export interface Sources {
  sectionSales(section: string): Promise<Sale[] | null>;
  /** Sections of the commune that have sales. */
  sectionIds(commune: string): Promise<string[] | null>;
  /** Section outlines of the commune. */
  outlines(commune: string): Promise<FeatureCollection | null>;
}

export interface Loaded {
  /** Past sales of the selected house or plot itself. */
  own: Ranked[];
  comparables: Ranked[];
  /** True when the size tolerance had to be widened from 30 % to 50 %. */
  widened: boolean;
  /** Number of sections searched. */
  sections: number;
}

const ENOUGH = 12;
const SECTION_CAP = { maison: 8, appartement: 8, terrain: 30 } as const;

/**
 * Finds comparable sales around a parcel: its own section first, then the
 * nearest sections one by one, until there are enough or the cap is reached.
 * For land every section up to the cap is loaded. Known limit: a sale reaching
 * beyond the loaded sections (or into another commune) is still seen in part.
 */
export async function loadComparables(
  src: Sources, parcel: string, origin: Point, inputs: Inputs, property: string[] = [parcel],
): Promise<Loaded> {
  const commune = parcel.slice(0, 5);
  const [ids, outlines] = await Promise.all([src.sectionIds(commune), src.outlines(commune)]);
  const order = sectionsByDistance(outlines, origin, parcel.slice(0, 10), ids ?? []).slice(0, SECTION_CAP[inputs.kind]);

  const rows: Sale[] = [];
  let result: Loaded = { own: [], comparables: [], widened: false, sections: 0 };
  for (const [i, section] of order.entries()) {
    const sales = await src.sectionSales(section);
    if (sales) rows.push(...sales);
    const clean = cleanSales(rows, inputs.kind).filter((c) => inputs.kind !== 'terrain' || c.nature === inputs.nature);
    const { own, others } = splitOwn(clean, property, inputs.kind);
    const sized = bySize(others, inputs.surface);
    result = { own: rank(own, origin), comparables: rank(sized.items, origin), widened: sized.widened, sections: i + 1 };
    // Land: never stop early. A land sale often spans several sections, and judged from one
    // section its full price would be divided by part of its area.
    if (inputs.kind !== 'terrain' && sized.items.length >= ENOUGH) break;
  }
  return result;
}
