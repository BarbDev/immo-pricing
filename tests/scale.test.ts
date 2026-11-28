import { expect, test } from 'vitest';
import { buildScale, matchExpression } from '../src/app/map/scale';
import type { Stat } from '../src/app/api';

test('scale spans min, median and max', () => {
  const s = buildScale([1069, 1268, 1719, null])!;
  expect([s.min, s.median, s.max]).toEqual([1069, 1268, 1719]);
  expect(s.legend).toEqual({ min: 1000, pivot: 1300, max: 2000 });
});

test('colours hit the three anchors and interpolate between', () => {
  const s = buildScale([1000, 2000, 3000])!;
  expect(s.color(1000)).toBe('#028758');
  expect(s.color(2000)).toBe('#fff64e');
  expect(s.color(3000)).toBe('#cc000a');
  expect(s.color(1500)).toBe('#81bf53');
  expect(s.color(2500)).toBe('#e67b2c');
});

test('values outside the range are clamped', () => {
  const s = buildScale([1000, 2000, 3000])!;
  expect(s.color(5000)).toBe('#cc000a');
  expect(s.color(10)).toBe('#028758');
});

test('missing values have no colour', () => {
  const s = buildScale([1000, 2000])!;
  expect(s.color(null)).toBeNull();
  expect(s.color(undefined)).toBeNull();
  expect(s.color(NaN)).toBeNull();
});

test('no usable value gives no scale', () => {
  expect(buildScale([null, undefined])).toBeNull();
  expect(buildScale([])).toBeNull();
});

test('a single value or identical values do not divide by zero', () => {
  expect(buildScale([800])!.color(800)).toBe('#fff64e');
  expect(buildScale([800, 800, 800])!.color(800)).toBe('#fff64e');
});

test('median of an even count is the mean of the middle two', () => {
  expect(buildScale([4, 1, 3, 2])!.median).toBe(2.5);
});

test('matchExpression colours rows that have a value', () => {
  const rows = [{ c: 'A', m_am: 1000 }, { c: 'B', m_am: null }, { c: 'C', m_am: 3000 }] as Stat[];
  const scale = buildScale(rows.map((r) => r.m_am))!;
  expect(matchExpression(rows, 'm_am', scale, 'code')).toEqual(
    ['match', ['get', 'code'], 'A', '#028758', 'C', '#cc000a', 'rgba(0,0,0,0)']);
});

test('matchExpression with nothing to colour is plain transparent', () => {
  const scale = buildScale([1])!;
  expect(matchExpression([{ c: 'B', m_am: null }] as Stat[], 'm_am', scale, 'code')).toBe('rgba(0,0,0,0)');
});

test('matchExpression ignores duplicate codes', () => {
  const rows = [{ c: 'A', m_am: 1000 }, { c: 'A', m_am: 1000 }] as Stat[];
  const expr = matchExpression(rows, 'm_am', buildScale([1000])!, 'code') as unknown[];
  expect(expr.filter((x) => x === 'A').length).toBe(1);
});
