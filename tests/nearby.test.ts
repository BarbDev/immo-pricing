import { expect, test } from 'vitest';
import { distanceM } from '../src/app/estimate/nearby';

test('distanceM measures metres on the ground', () => {
  expect(distanceM({ lat: 46.6, lng: 4.98 }, { lat: 46.601, lng: 4.98 }) / 111.2).toBeCloseTo(1, 2);
  expect(distanceM({ lat: 46.6, lng: 4.98 }, { lat: 46.6, lng: 4.98 })).toBe(0);
});
