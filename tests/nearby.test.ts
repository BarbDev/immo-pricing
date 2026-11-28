import { expect, test } from 'vitest';
import { distanceM } from '../src/app/estimate/nearby';

test('distanceM measures metres on the ground', () => {
  expect(distanceM({ lat: 46.6, lng: 4.98 }, { lat: 46.601, lng: 4.98 }) / 111.2).toBeCloseTo(1, 2);
  expect(distanceM({ lat: 46.6, lng: 4.98 }, { lat: 46.6, lng: 4.98 })).toBe(0);
});

import type { FeatureCollection } from 'geojson';
import { sectionsByDistance } from '../src/app/estimate/nearby';

const square = (lng: number, lat: number) => [[[lng, lat], [lng + 0.01, lat], [lng + 0.01, lat + 0.01], [lng, lat + 0.01], [lng, lat]]];
const outlines = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { id: '715220000C' }, geometry: { type: 'Polygon', coordinates: square(5.2, 46.6) } },
    { type: 'Feature', properties: { id: '715220000B' }, geometry: { type: 'Polygon', coordinates: square(5.0, 46.6) } },
    { type: 'Feature', properties: { id: '715220000A' }, geometry: { type: 'MultiPolygon', coordinates: [square(9, 9), square(5.05, 46.6)] } },
    { type: 'Feature', properties: { id: '715220000Z' }, geometry: { type: 'Polygon', coordinates: square(5.001, 46.6) } },
    { type: 'Feature', properties: {}, geometry: null },
  ],
} as unknown as FeatureCollection;
const origin = { lat: 46.605, lng: 5.005 };

test('sectionsByDistance puts the own section first, then known sections nearest first', () => {
  expect(sectionsByDistance(outlines, origin, '715220000B', ['715220000A', '715220000B', '715220000C', '715220000X']))
    .toEqual(['715220000B', '715220000A', '715220000C']);
});

test('sectionsByDistance without outlines is just the own section', () => {
  expect(sectionsByDistance(null, origin, '715220000B', ['715220000A'])).toEqual(['715220000B']);
});
