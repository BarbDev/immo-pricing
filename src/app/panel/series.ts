import type { Distribution, Stat } from '../api';
import { COUNT_FIELD, DISTRIBUTION_KEY, MEDIAN_FIELD, type Filtre } from '../codes';
import { entier } from '../format';

export interface Headline { median: number | null; count: number | null }

/** Median €/m² and number of sales of one statistics row, for the active filter. */
export function headline(row: Stat | null | undefined, filtre: Filtre): Headline {
  const median = row?.[MEDIAN_FIELD[filtre]] ?? null;
  const count = row?.[COUNT_FIELD[filtre]] ?? null;
  return median === null ? { median: null, count: null } : { median, count };
}

export type HistoryLevel = 'fra' | 'departement' | 'commune' | 'section';
export interface LineData { labels: string[]; datasets: { label: string; level: HistoryLevel; data: (number | null)[] }[] }

const LEVEL_NAME: Record<HistoryLevel, string> = { fra: 'France', departement: 'département', commune: 'commune', section: 'section' };

/**
 * Monthly medians of several areas on a shared month axis. Areas without any value are left out.
 * Areas of the same name (the commune and the département of Mayenne) get their level appended.
 */
export function historyData(named: { label: string; level: HistoryLevel; rows: Stat[] | null }[], filtre: Filtre): LineData {
  const field = MEDIAN_FIELD[filtre];
  const usable = named
    .map(({ label, level, rows }) => ({
      label,
      level,
      byMonth: new Map((rows ?? []).filter((r) => r.d && r[field] != null).map((r) => [r.d!, r[field]!])),
    }))
    .filter((s) => s.byMonth.size > 0);
  const labels = [...new Set(usable.flatMap((s) => [...s.byMonth.keys()]))].sort();
  const shared = (label: string) => usable.filter((s) => s.label === label).length > 1;
  return {
    labels,
    datasets: usable.map((s) => ({
      label: shared(s.label) ? `${s.label} (${LEVEL_NAME[s.level]})` : s.label,
      level: s.level,
      data: labels.map((m) => s.byMonth.get(m) ?? null),
    })),
  };
}

export interface BarData { labels: string[]; values: number[] }

export function distributionData(d: Distribution | null, filtre: Filtre): BarData | null {
  const bins = d?.[DISTRIBUTION_KEY[filtre]];
  if (!bins?.xaxis?.length || bins.yaxis?.length !== bins.xaxis.length) return null;
  return {
    labels: bins.xaxis.map(([from, to]) => `${entier(from)} – ${entier(to)} €`),
    values: bins.yaxis,
  };
}

/** Most recent month ('YYYY-MM') present in a series. */
export function lastMonth(rows: Stat[] | null): string | null {
  const months = (rows ?? []).map((r) => r.d).filter((d): d is string => !!d).sort();
  return months.at(-1) ?? null;
}
