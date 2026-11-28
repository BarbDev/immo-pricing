import type { Stat } from '../api';
import { MIN_COMPARABLES, type Kind, type Ranked } from './comparables';

const SERIES_FIELD = { maison: 'm_m', appartement: 'm_a' } as const;
const WINDOW = 12;
const MIN_MONTHS = 3;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/**
 * Factor bringing a past price to today's level: the area's recent median
 * price per m² (last 12 months) over its median around the sale date.
 * Null when it cannot be computed reliably; land has no price index.
 */
export function adjustFactor(series: Stat[] | null, kind: Kind, saleDate: string): number | null {
  if (kind === 'terrain' || !series?.length) return null;
  const field = SERIES_FIELD[kind];
  const sorted = [...series].filter((r) => r.d).sort((a, b) => a.d!.localeCompare(b.d!));
  const values = (from: number, to: number) =>
    sorted.slice(Math.max(0, from), Math.max(0, to)).map((r) => r[field]).filter((v): v is number => v != null);
  const recent = values(sorted.length - WINDOW, sorted.length);
  const month = saleDate.slice(0, 7);
  // Position of the sale month, clamped into the series when the sale falls outside it.
  const after = sorted.findIndex((r) => r.d! >= month);
  const at = after === -1 ? sorted.length - 1 : after;
  const then = values(at - WINDOW / 2, at + WINDOW / 2);
  if (recent.length < MIN_MONTHS || then.length < MIN_MONTHS) return null;
  return mean(recent) / mean(then);
}

export interface Priced extends Ranked {
  /** Price per m², at today's level when `adjusted`. */
  perM2: number;
  /** Price per m² as sold. */
  rawPerM2: number;
  adjusted: boolean;
  /** Too far from the others to be used in the estimate. */
  outlier: boolean;
}

/** Linear-interpolation quantile of an ascending list. */
function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Prices per m² of the comparables, adjusted to today when the index allows it for all of them. */
export function price(list: Ranked[], series: Stat[] | null, kind: Kind): { items: Priced[]; adjusted: boolean } {
  const factors = list.map((c) => adjustFactor(series, kind, c.date));
  const adjusted = list.length > 0 && factors.every((f) => f !== null);
  const perM2 = list.map((c, i) => (c.price / c.surface) * (adjusted ? factors[i]! : 1));
  const sorted = [...perM2].sort((a, b) => a - b);
  const q1 = sorted.length ? quantile(sorted, 0.25) : 0;
  const q3 = sorted.length ? quantile(sorted, 0.75) : 0;
  const reach = 1.5 * (q3 - q1);
  return {
    adjusted,
    items: list.map((c, i) => ({
      ...c, perM2: perM2[i], rawPerM2: c.price / c.surface, adjusted,
      outlier: perM2[i] < q1 - reach || perM2[i] > q3 + reach,
    })),
  };
}

export type Reliability = 'bonne' | 'moyenne' | 'faible';
export interface Estimate {
  low: number; median: number; high: number;
  perM2Low: number; perM2High: number;
  count: number;
  reliability: Reliability;
}

const toThousand = (v: number) => Math.round(v / 1000) * 1000;

/** Price range for a surface: quartiles of the comparables' price per m². Null with fewer than five. */
export function estimate(items: Priced[], surface: number): Estimate | null {
  const values = items.filter((i) => !i.outlier).map((i) => i.perM2).sort((a, b) => a - b);
  if (values.length < MIN_COMPARABLES) return null;
  const q1 = quantile(values, 0.25);
  const median = quantile(values, 0.5);
  const q3 = quantile(values, 0.75);
  const spread = (q3 - q1) / median;
  const reliability: Reliability = values.length >= 15 && spread <= 0.3 ? 'bonne'
    : values.length >= 8 && spread <= 0.5 ? 'moyenne' : 'faible';
  return {
    low: toThousand(q1 * surface), median: toThousand(median * surface), high: toThousand(q3 * surface),
    perM2Low: Math.round(q1), perM2High: Math.round(q3), count: values.length, reliability,
  };
}
