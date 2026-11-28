import { expect, test } from 'vitest';
import { demote, flyZoom, maxLevelAt } from '../src/app/map/zoom';

test('flyZoom per level, closer in dense areas', () => {
  expect(flyZoom('fra', '')).toBe(5);
  expect(flyZoom('departement', '71')).toBe(9);
  expect(flyZoom('departement', '75')).toBe(10.8);
  expect(flyZoom('commune', '71522')).toBe(12);
  expect(flyZoom('commune', '75101')).toBe(13.5);
  expect(flyZoom('commune', '69381')).toBe(13.5);
  expect(flyZoom('commune', '93001')).toBe(13.5);
  expect(flyZoom('section', '715220000B')).toBe(15);
  expect(flyZoom('section', '132010000A')).toBe(16);
  expect(flyZoom('parcelle', '715220000B1249')).toBe(17);
});

test('maxLevelAt gives the deepest level a zoom can show', () => {
  expect(maxLevelAt(5)).toBe('fra');
  expect(maxLevelAt(7.5)).toBe('departement');
  expect(maxLevelAt(10.4)).toBe('departement');
  expect(maxLevelAt(10.5)).toBe('commune');
  expect(maxLevelAt(13)).toBe('parcelle');
  expect(maxLevelAt(18)).toBe('parcelle');
});

test('every fly zoom keeps its own level', () => {
  for (const [level, code] of [['departement', '71'], ['departement', '75'], ['commune', '71522'],
    ['commune', '75101'], ['section', '715220000B'], ['parcelle', '715220000B1249']] as const) {
    expect(demote(level, code, flyZoom(level, code))).toBeNull();
  }
});

test('demote returns the ancestor when zoomed out too far', () => {
  expect(demote('parcelle', '715220000B1249', 12)).toEqual({ level: 'commune', code: '71522' });
  expect(demote('section', '715220000B', 9)).toEqual({ level: 'departement', code: '71' });
  expect(demote('commune', '97411', 8)).toEqual({ level: 'departement', code: '974' });
  expect(demote('departement', '71', 5)).toEqual({ level: 'fra', code: '' });
  expect(demote('fra', '', 3)).toBeNull();
  expect(demote('commune', '71522', 12)).toBeNull();
});
