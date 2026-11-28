import { expect, test } from 'vitest';
import { dateFr, entier, euros, eurosM2, eurosM2Fine, moisFr } from '../src/app/format';

const norm = (s: string) => s.replace(/[  ]/g, ' ');

test('money formatting', () => {
  expect(norm(eurosM2(1268))).toBe('1 268 €/m²');
  expect(norm(euros(10987))).toBe('10 987 €');
  expect(norm(euros(10987.6))).toBe('10 988 €');
  expect(norm(entier(148469))).toBe('148 469');
});

test('missing values render as a dash', () => {
  expect(eurosM2(null)).toBe('—');
  expect(euros(undefined)).toBe('—');
  expect(entier(null)).toBe('—');
  expect(euros(NaN)).toBe('—');
});

test('dates', () => {
  expect(dateFr('2026-03-27')).toBe('27/03/2026');
  expect(moisFr('2021-07')).toBe('juil. 2021');
  expect(moisFr('2026-10')).toBe('oct. 2026');
});

test('eurosM2Fine keeps cents under 10 €/m²', () => {
  expect(norm(eurosM2Fine(0.17))).toBe('0,17 €/m²');
  expect(norm(eurosM2Fine(9.5))).toBe('9,50 €/m²');
  expect(norm(eurosM2Fine(10))).toBe('10 €/m²');
  expect(norm(eurosM2Fine(2568.6))).toBe('2 569 €/m²');
  expect(eurosM2Fine(null)).toBe('—');
});
