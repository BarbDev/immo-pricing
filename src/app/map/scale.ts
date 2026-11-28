import type { ExpressionSpecification } from 'maplibre-gl';
import type { Stat } from '../api';

type Rgb = [number, number, number];
const LOW: Rgb = [0x02, 0x87, 0x58];
const MID: Rgb = [0xff, 0xf6, 0x4e];
const HIGH: Rgb = [0xcc, 0x00, 0x0a];
const TRANSPARENT = 'rgba(0,0,0,0)';

export interface Scale {
  min: number;
  median: number;
  max: number;
  /** Rounded values shown in the legend. */
  legend: { min: number; pivot: number; max: number };
  /** '#rrggbb', or null when there is no value. */
  color(v: number | null | undefined): string | null;
}

const usable = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

function mix(a: Rgb, b: Rgb, t: number): string {
  return '#' + a.map((c, i) => Math.round(c + (b[i] - c) * t).toString(16).padStart(2, '0')).join('');
}

/** Green → yellow → red over [min, median, max] of the given values. */
export function buildScale(values: (number | null | undefined)[]): Scale | null {
  const sorted = values.filter(usable).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const half = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  return {
    min, median, max,
    legend: {
      min: Math.floor(min / 100) * 100,
      pivot: Math.ceil(median / 100) * 100,
      max: Math.ceil(max / 1000) * 1000,
    },
    color(v) {
      if (!usable(v)) return null;
      if (v <= median) return median === min ? mix(MID, MID, 0) : mix(LOW, MID, Math.max(0, (v - min) / (median - min)));
      return mix(MID, HIGH, Math.min(1, (v - median) / (max - median)));
    },
  };
}

/**
 * MapLibre `match` expression colouring features by the row whose code equals
 * the feature's `key` property. Rows without a value stay transparent.
 */
export function matchExpression(rows: Stat[], field: keyof Stat, scale: Scale, key: 'code' | 'id'): ExpressionSpecification | string {
  const cases: unknown[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const color = scale.color(row[field] as number | null);
    if (color === null || seen.has(row.c)) continue;
    seen.add(row.c);
    cases.push(row.c, color);
  }
  return cases.length
    ? (['match', ['get', key], ...cases, TRANSPARENT] as unknown as ExpressionSpecification)
    : TRANSPARENT;
}
