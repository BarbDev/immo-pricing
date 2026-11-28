import { expect, test } from 'vitest';
import { parseNumber, validInputs } from '../src/app/estimate/inputs';

const none = { est: null, surf: null, terrain: null, nature: null, pieces: null, dpe: null };

test('nothing chosen: no inputs and no errors', () => {
  expect(validInputs(none)).toEqual({ inputs: null, errors: {} });
});

test('a house or flat needs a living area', () => {
  expect(validInputs({ ...none, est: 'maison' })).toEqual({ inputs: null, errors: { surf: 'Indiquez une surface' } });
  expect(validInputs({ ...none, est: 'appartement', surf: 45, pieces: 2, dpe: 'C' })).toEqual({
    inputs: { kind: 'appartement', surface: 45, land: null, nature: null, rooms: 2, dpe: 'C' }, errors: {},
  });
});

test('a house carries its land area for information', () => {
  expect(validInputs({ ...none, est: 'maison', surf: 90, terrain: 500 }).inputs)
    .toEqual({ kind: 'maison', surface: 90, land: 500, nature: null, rooms: null, dpe: null });
});

test('land needs an area and a nature, and its surface is the land area', () => {
  expect(validInputs({ ...none, est: 'terrain' }).errors)
    .toEqual({ terrain: 'Indiquez une surface', nature: 'Indiquez la nature du terrain' });
  expect(validInputs({ ...none, est: 'terrain', terrain: 800 }).inputs).toBeNull();
  expect(validInputs({ ...none, est: 'terrain', terrain: 800, nature: 'batir', surf: 70, dpe: 'D' }).inputs)
    .toEqual({ kind: 'terrain', surface: 800, land: 800, nature: 'batir', rooms: null, dpe: null });
});

test('parseNumber reads a decimal with a comma or a point', () => {
  expect(parseNumber('12,5', 2000)).toEqual({ value: 12.5, invalid: false });
  expect(parseNumber(' 80.25 ', 2000)).toEqual({ value: 80.25, invalid: false });
});

test('parseNumber: an empty field is no value, not an error', () => {
  expect(parseNumber('  ', 2000)).toEqual({ value: null, invalid: false });
});

test('parseNumber rejects text, zero, negatives and values over the maximum', () => {
  for (const text of ['80 m2', 'abc', '0', '-3', '2001']) {
    expect(parseNumber(text, 2000)).toEqual({ value: null, invalid: true });
  }
});

test('parseNumber can require a whole number', () => {
  expect(parseNumber('3', 99, true)).toEqual({ value: 3, invalid: false });
  expect(parseNumber('2,5', 99, true)).toEqual({ value: null, invalid: true });
});
