import { expect, test } from 'vitest';
import type { Distribution, Stat } from '../src/app/api';
import { distributionData, headline, historyData, lastMonth } from '../src/app/panel/series';

const norm = (s: string) => s.replace(/[  ]/g, ' ');
const row = { c: '71522', n: 'Simandre', p: '71', m: 25, a: null, l: null, am: 25, m_m: 1719, m_a: null, m_l: null, m_am: 1719 } as Stat;

test('headline reads the median and count for the filter', () => {
  expect(headline(row, 'tous')).toEqual({ median: 1719, count: 25 });
  expect(headline(row, 'maison')).toEqual({ median: 1719, count: 25 });
});

test('headline is empty when the filter has no sales or there is no row', () => {
  expect(headline(row, 'appartement')).toEqual({ median: null, count: null });
  expect(headline(null, 'tous')).toEqual({ median: null, count: null });
  expect(headline(undefined, 'tous')).toEqual({ median: null, count: null });
});

test('historyData aligns series on the union of months and drops empty ones', () => {
  const h = historyData([
    { label: 'Simandre', level: 'commune', rows: [{ d: '2021-08', m_am: null }, { d: '2021-07', m_am: 979 }] as Stat[] },
    { label: 'France', level: 'fra', rows: [{ d: '2021-07', m_am: 2500 }, { d: '2021-08', m_am: 2469 }, { d: '2021-09', m_am: 2562 }] as Stat[] },
    { label: 'Saône-et-Loire', level: 'departement', rows: null },
    { label: 'Vide', level: 'section', rows: [{ d: '2021-07', m_am: null }] as Stat[] },
  ], 'tous');
  expect(h.labels).toEqual(['2021-07', '2021-08', '2021-09']);
  expect(h.datasets).toEqual([
    { label: 'Simandre', level: 'commune', data: [979, null, null] },
    { label: 'France', level: 'fra', data: [2500, 2469, 2562] },
  ]);
});

test('historyData follows the filter', () => {
  const h = historyData([{ label: 'X', level: 'commune', rows: [{ d: '2021-07', m_am: 1, m_a: 7 }] as Stat[] }], 'appartement');
  expect(h.datasets[0].data).toEqual([7]);
});

test('historyData with nothing usable is empty', () => {
  expect(historyData([{ label: 'X', level: 'commune', rows: null }], 'tous')).toEqual({ labels: [], datasets: [] });
});

test('historyData tells apart a commune and a département of the same name', () => {
  const rows = [{ d: '2021-07', m_am: 1500 }] as Stat[];
  const h = historyData([
    { label: 'Mayenne', level: 'commune', rows },
    { label: 'Mayenne', level: 'departement', rows },
    { label: 'France', level: 'fra', rows },
  ], 'tous');
  expect(h.datasets.map((d) => [d.label, d.level])).toEqual([
    ['Mayenne (commune)', 'commune'], ['Mayenne (département)', 'departement'], ['France', 'fra'],
  ]);
});

test('historyData keeps a name as it is when its namesake has no data', () => {
  const rows = [{ d: '2021-07', m_am: 1500 }] as Stat[];
  const h = historyData([{ label: 'Mayenne', level: 'commune', rows: null }, { label: 'Mayenne', level: 'departement', rows }], 'tous');
  expect(h.datasets.map((d) => d.label)).toEqual(['Mayenne']);
});

const dist = {
  code_geo: '71522',
  maison: { xaxis: [[101, 800], [800, 1000]], yaxis: [15, 13] },
  apt_maison: { xaxis: [[101, 800], [800, 1000]], yaxis: [15, 13] },
  appartement: { xaxis: null, yaxis: null },
  local: { xaxis: [[1, 2]], yaxis: [] },
} as Distribution;

test('distributionData labels each bin with its price range', () => {
  const d = distributionData(dist, 'tous')!;
  expect(d.labels.map(norm)).toEqual(['101 – 800 €', '800 – 1 000 €']);
  expect(d.values).toEqual([15, 13]);
});

test('distributionData is null without bins', () => {
  expect(distributionData(dist, 'appartement')).toBeNull();
  expect(distributionData(dist, 'local')).toBeNull();
  expect(distributionData(null, 'tous')).toBeNull();
  expect(distributionData({ code_geo: 'x' } as Distribution, 'tous')).toBeNull();
});

test('lastMonth is the most recent month of a series', () => {
  expect(lastMonth([{ d: '2021-07' }, { d: '2026-06' }, { d: '2024-01' }] as Stat[])).toBe('2026-06');
  expect(lastMonth(null)).toBeNull();
  expect(lastMonth([])).toBeNull();
});
