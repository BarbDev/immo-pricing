import { expect, test } from 'vitest';
import { demote, flyZoom, jumpNeeded, levelForZoom, maxLevelAt, userZoom, viewAction } from '../src/app/map/zoom';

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

test('maxLevelAt uses the original thresholds 8 / 11 / 14', () => {
  expect(maxLevelAt(5)).toBe('fra');
  expect(maxLevelAt(7.9)).toBe('fra');
  expect(maxLevelAt(8)).toBe('departement');
  expect(maxLevelAt(10.9)).toBe('departement');
  expect(maxLevelAt(11)).toBe('commune');
  expect(maxLevelAt(13.9)).toBe('commune');
  expect(maxLevelAt(14)).toBe('parcelle');
});

test('levelForZoom is the level a zoom-in drills down to', () => {
  expect(levelForZoom(7)).toBe('fra');
  expect(levelForZoom(8)).toBe('departement');
  expect(levelForZoom(11)).toBe('commune');
  expect(levelForZoom(14)).toBe('section');
  expect(levelForZoom(19)).toBe('section');
});

test('every fly zoom keeps its own level', () => {
  for (const [level, code] of [['departement', '71'], ['departement', '75'], ['commune', '71522'],
    ['commune', '75101'], ['section', '715220000B'], ['parcelle', '715220000B1249']] as const) {
    expect(demote(level, code, flyZoom(level, code))).toBeNull();
  }
});

test('demote returns the ancestor when zoomed out too far', () => {
  expect(demote('parcelle', '715220000B1249', 13)).toEqual({ level: 'commune', code: '71522' });
  expect(demote('section', '715220000B', 9)).toEqual({ level: 'departement', code: '71' });
  expect(demote('commune', '97411', 8)).toEqual({ level: 'departement', code: '974' });
  expect(demote('departement', '71', 5)).toEqual({ level: 'fra', code: '' });
  expect(demote('fra', '', 3)).toBeNull();
  expect(demote('commune', '71522', 12)).toBeNull();
});

const fra = { level: 'fra', code: '' } as const;
const dep = { level: 'departement', code: '71' } as const;
const com = { level: 'commune', code: '71522' } as const;
const com2 = { level: 'commune', code: '71076' } as const;
const sec = { level: 'section', code: '715220000B' } as const;

test('first load keeps the view carried by the URL', () => {
  expect(viewAction(null, fra, 12, true)).toBe('none');
  expect(viewAction(null, com, 15, true)).toBe('none');
});

test('first load without a view goes to the selection', () => {
  expect(viewAction(null, com, 5, false)).toBe('locate');
  expect(viewAction(null, fra, 5, false)).toBe('none');
});

test('going back up zooms out only when the map is deeper than the level', () => {
  expect(viewAction(sec, com, 15, true)).toBe('zoomOut');
  expect(viewAction(sec, com, 12, true)).toBe('none');
  expect(viewAction(com, dep, 12, true)).toBe('zoomOut');
  expect(viewAction(com, fra, 12, true)).toBe('france');
  expect(viewAction(dep, fra, 6, true)).toBe('none');
});

test('any other selection is located, even at a zoom that suits its level', () => {
  expect(viewAction(com, com2, 12, true)).toBe('locate');
  expect(viewAction({ level: 'commune', code: '75101' }, { level: 'departement', code: '29' }, 12, true)).toBe('locate');
  expect(viewAction(dep, com, 9, true)).toBe('locate');
  expect(viewAction(fra, dep, 5, true)).toBe('locate');
});

test('an unchanged selection does nothing', () => {
  expect(viewAction(com, com, 12, true)).toBe('none');
});

const france = { lat: 46.6, lng: 2.5, zoom: 5 };
const lyon = { lat: 45.76, lng: 4.83, zoom: 12 };

test('history navigation to another view jumps there', () => {
  expect(jumpNeeded(france, lyon, france)).toBe(true);
  expect(jumpNeeded(null, lyon, france)).toBe(true);
});

test('a selection made while the map is flying does not snap it back to the stored view', () => {
  // The store still holds the view the flight started from; the map is somewhere on the way.
  expect(jumpNeeded(france, france, { lat: 46.1, lng: 3.6, zoom: 7.3 })).toBe(false);
});

test('a view the map already shows, or no view at all, needs no jump', () => {
  expect(jumpNeeded(france, lyon, { lat: 45.76001, lng: 4.83001, zoom: 12.001 })).toBe(false);
  expect(jumpNeeded(france, null, lyon)).toBe(false);
});

test('only a move the user made counts as zooming', () => {
  expect(userZoom(false, 9, 5)).toBe('in');
  expect(userZoom(false, 5, 9)).toBe('out');
  expect(userZoom(false, 9.005, 9)).toBeNull();
  expect(userZoom(true, 9, 5)).toBeNull();
  expect(userZoom(true, 5, 9)).toBeNull();
});
