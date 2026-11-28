import { expect, test } from 'vitest';
import { MAX_GROUP, autoGroup, cleanGroup, toggle, totalArea } from '../src/app/group';
import type { Mutation } from '../src/app/panel/sales';

const M = '71522000AB0001';
const A = '71522000AB0002';
const B = '71522000AC0003';
const X = '69381000AB0010';
const many = (n: number) => Array.from({ length: n }, (_, i) => `71522000AD${String(i + 1).padStart(4, '0')}`);
const sale = (date: string, parcels: string[]): Mutation =>
  ({ id: date, date, nature: 'Vente', price: 1, address: '', parcels, lots: [], land: [] });

test('cleanGroup keeps valid parcels of the same commune, once, without the main parcel', () => {
  expect(cleanGroup([A, M, A, 'junk', X, B], M)).toEqual([A, B]);
});

test('cleanGroup keeps at most 20 parcels', () => {
  expect(MAX_GROUP).toBe(20);
  expect(cleanGroup(many(25), M)).toHaveLength(20);
});

test('toggle adds a parcel and removes it again', () => {
  expect(toggle([], M, A)).toEqual([A]);
  expect(toggle([A], M, A)).toEqual([]);
});

test('toggle ignores the main parcel', () => {
  expect(toggle([A], M, M)).toEqual([A]);
});

test('toggle does not grow a full group', () => {
  expect(toggle(many(20), M, A)).toEqual(many(20));
});

test('autoGroup takes the other parcels of the most recent sale', () => {
  expect(autoGroup([sale('2020-01-01', [M, B]), sale('2024-05-01', [M, A])], M)).toEqual({ parcels: [A], date: '2024-05-01' });
});

test('autoGroup skips a sale of the main parcel alone', () => {
  expect(autoGroup([sale('2024-05-01', [M]), sale('2020-01-01', [M, B])], M)).toEqual({ parcels: [B], date: '2020-01-01' });
});

test('autoGroup finds nothing without a joint sale of the main parcel', () => {
  expect(autoGroup([sale('2024-05-01', [A, B])], M)).toBeNull();
  expect(autoGroup([], M)).toBeNull();
});

test('totalArea sums known areas only when all are known', () => {
  expect(totalArea([100, 250])).toBe(350);
  expect(totalArea([100, null])).toBeNull();
  expect(totalArea([])).toBeNull();
});
