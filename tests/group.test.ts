import { expect, test } from 'vitest';
import { MAX_GROUP, areasOf, autoGroup, cleanGroup, clickAction, followArea, toggle, totalArea } from '../src/app/group';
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

test('cleanGroup keeps at most 60 parcels', () => {
  expect(MAX_GROUP).toBe(60);
  expect(cleanGroup(many(65), M)).toHaveLength(60);
});

test('toggle adds a parcel and removes it again', () => {
  expect(toggle([], M, A)).toEqual([A]);
  expect(toggle([A], M, A)).toEqual([]);
});

test('toggle ignores the main parcel', () => {
  expect(toggle([A], M, M)).toEqual([A]);
});

test('toggle does not grow a full group', () => {
  expect(toggle(many(60), M, A)).toEqual(many(60));
});

test('autoGroup takes the other parcels of the most recent sale', () => {
  expect(autoGroup([sale('2020-01-01', [M, B]), sale('2024-05-01', [M, A])], M)).toEqual({ parcels: [A], date: '2024-05-01' });
});

test('autoGroup only trusts the most recent sale: sold alone since, no group', () => {
  expect(autoGroup([sale('2024-05-01', [M]), sale('2020-01-01', [M, B])], M)).toBeNull();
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

test('the pre-filled land area follows the property, a typed value does not', () => {
  expect(followArea(null, null, 350)).toBe(350);
  expect(followArea(100, 100, 350)).toBe(350);
  expect(followArea(5000, 100, 350)).toBeUndefined();
});

test('a pre-filled land area is emptied when the new total is unknown', () => {
  expect(followArea(100, 100, null)).toBeNull();
  expect(followArea(null, null, null)).toBeUndefined();
  expect(followArea(5000, 100, null)).toBeUndefined();
});

test('while grouping, a click edits the property or does nothing — it never changes the selection', () => {
  expect(clickAction(true, 'parcelle', 'parcelle')).toBe('toggle');
  expect(clickAction(true, 'parcelle', 'section')).toBe('ignore');
  expect(clickAction(true, 'parcelle', 'commune')).toBe('ignore');
  expect(clickAction(true, 'section', 'parcelle')).toBe('select');
  expect(clickAction(false, 'parcelle', 'parcelle')).toBe('select');
  expect(clickAction(false, 'parcelle', 'section')).toBe('select');
});

test('areasOf gives each parcel its area, in the order asked', () => {
  // A parcel straddling two map tiles comes back twice.
  const features = [
    { properties: { id: A, contenance: 250 } },
    { properties: { id: M, contenance: 100 } },
    { properties: { id: A, contenance: 250 } },
  ];
  expect(areasOf([M, A], features)).toEqual([100, 250]);
});

test('areasOf is null for a parcel that is not loaded or has no usable area', () => {
  const features = [{ properties: { id: M, contenance: 0 } }, { properties: { id: A } }];
  expect(areasOf([M, A, B], features)).toEqual([null, null, null]);
});
