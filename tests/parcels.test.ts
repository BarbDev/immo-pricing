import { expect, test } from 'vitest';
import type { FeatureCollection } from 'geojson';
import { parcelsOfSection } from '../src/app/search/parcels';

const square = (x: number, y: number) => [[[x, y], [x + 2, y], [x + 2, y + 4], [x, y + 4], [x, y]]];
const fc = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { id: '715220000B0010', numero: '10' }, geometry: { type: 'Polygon', coordinates: square(4, 46) } },
    { type: 'Feature', properties: { id: '715220000B0002', numero: '2' },
      geometry: { type: 'MultiPolygon', coordinates: [square(0, 0), square(10, 10)] } },
    { type: 'Feature', properties: { id: '715220000A0001', numero: '1' }, geometry: { type: 'Polygon', coordinates: square(1, 1) } },
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: square(1, 1) } },
    { type: 'Feature', properties: { id: '715220000B0003', numero: '3' }, geometry: null },
  ],
} as unknown as FeatureCollection;

test('lists the parcels of a section in numeric order with their centre', () => {
  expect(parcelsOfSection(fc, '715220000B')).toEqual([
    { id: '715220000B0002', numero: '2', lat: 7, lng: 6 },
    { id: '715220000B0010', numero: '10', lat: 48, lng: 5 },
  ]);
});

test('no collection or no match gives an empty list', () => {
  expect(parcelsOfSection(null, '715220000B')).toEqual([]);
  expect(parcelsOfSection(fc, '715220000Z')).toEqual([]);
});
