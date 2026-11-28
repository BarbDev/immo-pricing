import { expect, test } from 'vitest';
import type { Stat } from '../src/app/api';
import type { Ranked } from '../src/app/estimate/comparables';
import { adjustFactor, estimate, price, type Priced } from '../src/app/estimate/estimate';
import type { Kind } from '../src/app/estimate/comparables';

const months = (n: number, value: (i: number) => number | null, field: 'm_m' | 'm_a' = 'm_m') =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2021, 6 + i, 1));
    return { d: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, [field]: value(i) } as unknown as Stat;
  });
const rising = months(36, (i) => 1000 + i * 10); // 2021-07 .. 2024-06

test('an old sale is scaled up when prices have risen', () => {
  // last 12 months average 1295; window around 2022-01 (index 6): indices 0..11 average 1055
  expect(adjustFactor(rising, 'maison', '2022-01-15')).toBeCloseTo(1295 / 1055, 5);
});

test('a recent sale is hardly adjusted', () => {
  const f = adjustFactor(rising, 'maison', '2024-05-20')!;
  expect(f).toBeGreaterThan(0.98);
  expect(f).toBeLessThan(1.03);
});

test('a sale older than the series uses the first months', () => {
  expect(adjustFactor(rising, 'maison', '2019-03-01')).toBeCloseTo(1295 / 1025, 5); // indices 0..5
});

test('no factor for land, a missing series or too few values', () => {
  expect(adjustFactor(rising, 'terrain', '2022-01-15')).toBeNull();
  expect(adjustFactor(null, 'maison', '2022-01-15')).toBeNull();
  expect(adjustFactor(months(36, (i) => (i < 2 ? 1000 : null)), 'maison', '2022-01-15')).toBeNull();
  expect(adjustFactor(rising, 'appartement', '2022-01-15')).toBeNull(); // no flat medians in this series
});

test('flats use the flat medians', () => {
  expect(adjustFactor(months(36, (i) => 2000 + i * 20, 'm_a'), 'appartement', '2022-01-15')).toBeCloseTo(2590 / 2110, 5);
});

const item = (id: string, priceEur: number, surface: number, date = '2024-05-20'): Ranked => ({
  id, date, price: priceEur, kind: 'maison', surface, rooms: null, land: null, nature: null,
  parcel: 'P', parcels: ['P'], lat: null, lng: null, distance: null,
});

test('price per m² without a series is the plain ratio, unadjusted', () => {
  const r = price([item('a', 180000, 90), item('b', 100000, 50)], null, 'maison');
  expect(r.adjusted).toBe(false);
  expect(r.items.map((i) => [i.perM2, i.rawPerM2, i.adjusted])).toEqual([[2000, 2000, false], [2000, 2000, false]]);
});

test('with a series every price is brought to today', () => {
  const r = price([item('a', 105500, 100, '2022-01-15')], rising, 'maison');
  expect(r.adjusted).toBe(true);
  expect(r.items[0].rawPerM2).toBe(1055);
  expect(r.items[0].perM2).toBeCloseTo(1295, 5);
});

test('extreme values are flagged', () => {
  const list = [2000, 2100, 2200, 2300, 2400, 10].map((v, i) => item(String(i), v * 100, 100));
  expect(price(list, null, 'maison').items.map((i) => i.outlier)).toEqual([false, false, false, false, false, true]);
});

const priced = (values: number[], outliers: number[] = []): Priced[] =>
  [...values.map((v) => ({ v, outlier: false })), ...outliers.map((v) => ({ v, outlier: true }))]
    .map(({ v, outlier }, i) => ({ ...item(String(i), v, 1), perM2: v, rawPerM2: v, adjusted: false, outlier }));

test('estimate applies the quartiles to the surface, rounded to the thousand', () => {
  expect(estimate(priced([2000, 2200, 2400, 2600, 2800]), 70)).toEqual({
    low: 154000, median: 168000, high: 182000, perM2Low: 2200, perM2High: 2600, count: 5, reliability: 'faible',
  });
});

test('fewer than five usable comparables give no estimate', () => {
  expect(estimate(priced([2000, 2200, 2400, 2600]), 70)).toBeNull();
  expect(estimate(priced([2000, 2200, 2400, 2600], [9000, 9500]), 70)).toBeNull();
  expect(estimate([], 70)).toBeNull();
});

test('outliers do not count', () => {
  const e = estimate(priced([2000, 2200, 2400, 2600, 2800], [50000]), 70)!;
  expect(e.count).toBe(5);
  expect(e.median).toBe(168000);
});

test('reliability grows with the number and agreement of comparables', () => {
  const tight = (n: number) => priced(Array.from({ length: n }, (_, i) => 2000 + i * 10));
  expect(estimate(tight(20), 70)!.reliability).toBe('bonne');
  expect(estimate(tight(10), 70)!.reliability).toBe('moyenne');
  expect(estimate(tight(6), 70)!.reliability).toBe('faible');
  const spread = priced(Array.from({ length: 20 }, (_, i) => 1000 + i * 200));
  expect(estimate(spread, 70)!.reliability).toBe('faible');
});

const flags = (values: number[], kind: Kind = 'maison') =>
  price(values.map((v, i) => ({ ...item(String(i), v * 100, 100), kind })), null, kind).items.map((i) => i.outlier);

test('a symbolic price is flagged even among few or scattered comparables', () => {
  expect(flags([1, 900, 2000, 2100, 2200])).toEqual([true, false, false, false, false]);
  expect(flags([1, 5, 2000, 2100, 2200, 2300])).toEqual([true, true, false, false, false, false]);
  expect(flags([2000, 2100, 2200, 2300, 60000])).toEqual([false, false, false, false, true]);
});

test('ordinary spread is not flagged', () => {
  expect(flags([1500, 1800, 2000, 2400, 3200])).toEqual([false, false, false, false, false]);
});

test('land of very different kinds is not thrown out by the ten-fold rule', () => {
  expect(flags([0.2, 0.3, 0.5, 0.6, 14, 15, 18, 20], 'terrain')).toEqual(new Array(8).fill(false));
});

test('small amounts keep their precision', () => {
  const cheap = priced([0.2, 0.3, 0.4, 0.5, 0.6]);
  expect(estimate(cheap, 5000)).toMatchObject({ low: 1500, median: 2000, high: 2500, perM2Low: 0.3, perM2High: 0.5 });
  expect(estimate(priced([20, 22, 24, 26, 28]), 500)).toMatchObject({ low: 11000, median: 12000, high: 13000 });
  expect(estimate(priced([2.01, 2.2, 2.4, 2.6, 2.8]), 333)).toMatchObject({ low: 730, median: 800, high: 870 });
});
