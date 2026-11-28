import { expect, test } from 'vitest';
import {
  COUNT_FIELD, DISTRIBUTION_KEY, MEDIAN_FIELD, NO_DATA_DEPS,
  WHOLE_CITIES, ancestors, depOfCommune, isAncestor, levelOfCode, sectionPath, tableKey,
} from '../src/app/codes';

test('depOfCommune handles mainland, Corsica and overseas', () => {
  expect(depOfCommune('71522')).toBe('71');
  expect(depOfCommune('2A004')).toBe('2A');
  expect(depOfCommune('97411')).toBe('974');
});

test('levelOfCode recognises each level by shape', () => {
  expect(levelOfCode('')).toBe('fra');
  expect(levelOfCode('71')).toBe('departement');
  expect(levelOfCode('2B')).toBe('departement');
  expect(levelOfCode('974')).toBe('departement');
  expect(levelOfCode('75101')).toBe('commune');
  expect(levelOfCode('2A004')).toBe('commune');
  expect(levelOfCode('715220000B')).toBe('section');
  expect(levelOfCode('715220000B1249')).toBe('parcelle');
});

test('levelOfCode rejects malformed codes', () => {
  expect(levelOfCode('abc-def')).toBeNull();
  expect(levelOfCode('7')).toBeNull();
  expect(levelOfCode('71522 000B')).toBeNull();
});

test('ancestors lists every enclosing level', () => {
  expect(ancestors('parcelle', '715220000B1249')).toEqual({
    dep: '71', commune: '71522', section: '715220000B', parcelle: '715220000B1249',
  });
  expect(ancestors('section', '715220000B')).toEqual({ dep: '71', commune: '71522', section: '715220000B' });
  expect(ancestors('commune', '97411')).toEqual({ dep: '974', commune: '97411' });
  expect(ancestors('departement', '2A')).toEqual({ dep: '2A' });
  expect(ancestors('fra', '')).toEqual({});
});

test('sectionPath splits commune and section', () => {
  expect(sectionPath('715220000B1249')).toEqual({ insee: '71522', section5: '0000B' });
  expect(sectionPath('715220000B')).toEqual({ insee: '71522', section5: '0000B' });
});

test('filter mappings', () => {
  expect(MEDIAN_FIELD).toEqual({ tous: 'm_am', maison: 'm_m', appartement: 'm_a', local: 'm_l' });
  expect(COUNT_FIELD).toEqual({ tous: 'am', maison: 'm', appartement: 'a', local: 'l' });
  expect(DISTRIBUTION_KEY).toEqual({ tous: 'apt_maison', maison: 'maison', appartement: 'appartement', local: 'local' });
  expect(NO_DATA_DEPS).toEqual(['57', '67', '68', '976']);
});

test('tableKey maps a selection to the sales-table query key', () => {
  expect(tableKey('fra', '')).toBeNull();
  expect(tableKey('departement', '71')).toEqual({ key: 'dep', code: '71' });
  expect(tableKey('commune', '71522')).toEqual({ key: 'com', code: '71522' });
  expect(tableKey('section', '715220000B')).toEqual({ key: 'section', code: '715220000B' });
  expect(tableKey('parcelle', '715220000B1249')).toEqual({ key: 'parcelle', code: '715220000B1249' });
});

test('whole-city codes of Paris, Lyon and Marseille are known', () => {
  expect(WHOLE_CITIES).toEqual(['75056', '69123', '13055']);
});

test('isAncestor compares selections across levels', () => {
  const sel = (level: string, code: string) => ({ level, code }) as never;
  expect(isAncestor(sel('fra', ''), sel('commune', '71522'))).toBe(true);
  expect(isAncestor(sel('departement', '71'), sel('parcelle', '715220000B1249'))).toBe(true);
  expect(isAncestor(sel('commune', '71522'), sel('section', '715220000B'))).toBe(true);
  expect(isAncestor(sel('departement', '974'), sel('commune', '97411'))).toBe(true);
  expect(isAncestor(sel('departement', '97'), sel('commune', '97411'))).toBe(false);
  expect(isAncestor(sel('commune', '71076'), sel('section', '715220000B'))).toBe(false);
  expect(isAncestor(sel('commune', '71522'), sel('commune', '71522'))).toBe(false);
  expect(isAncestor(sel('section', '715220000B'), sel('commune', '71522'))).toBe(false);
});
