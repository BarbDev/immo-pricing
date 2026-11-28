import { expect, test } from 'vitest';
import { DEFAULT_STATE, parseQuery, toQuery } from '../src/app/url';

const q = 'onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51';

test('parses the reference link', () => {
  expect(parseQuery('?' + q)).toEqual({
    onglet: 'carte', filtre: 'tous', level: 'parcelle', code: '715220000B1249',
    lat: 46.60008, lng: 4.98873, zoom: 17.51,
    est: null, surf: null, terrain: null, nature: null, pieces: null, dpe: null, avec: [],
  });
});

test('round-trips the reference link', () => {
  expect(toQuery(parseQuery('?' + q))).toBe(q);
});

test('empty query gives defaults', () => {
  expect(parseQuery('')).toEqual(DEFAULT_STATE);
  expect(toQuery(DEFAULT_STATE)).toBe('onglet=carte&filtre=tous&level=fra');
});

test('unknown tab or filter falls back', () => {
  expect(parseQuery('?onglet=faq').onglet).toBe('carte');
  expect(parseQuery('?onglet=exports').onglet).toBe('carte');
  expect(parseQuery('?onglet=tableau').onglet).toBe('tableau');
  expect(parseQuery('?onglet=sources').onglet).toBe('sources');
  expect(parseQuery('?filtre=chateau').filtre).toBe('tous');
  expect(parseQuery('?filtre=local').filtre).toBe('local');
});

test('level and code must agree, otherwise France', () => {
  expect(parseQuery('?level=parcelle&code=71')).toMatchObject({ level: 'fra', code: '' });
  expect(parseQuery('?level=commune')).toMatchObject({ level: 'fra', code: '' });
  expect(parseQuery('?level=chateau&code=71')).toMatchObject({ level: 'fra', code: '' });
  expect(parseQuery('?level=fra&code=71')).toMatchObject({ level: 'fra', code: '' });
  expect(parseQuery('?level=departement&code=2A')).toMatchObject({ level: 'departement', code: '2A' });
});

test('a view is all-or-nothing: one bad number drops lat, lng and zoom', () => {
  expect(parseQuery('?lat=abc&lng=4&zoom=x')).toMatchObject({ lat: null, lng: null, zoom: null });
  expect(parseQuery('?lat=46.6')).toMatchObject({ lat: null, lng: null, zoom: null });
  expect(parseQuery('?lat=&lng=2&zoom=Infinity')).toMatchObject({ lat: null, lng: null, zoom: null });
  expect(parseQuery('?lat=46.6&lng=2.5&zoom=6')).toMatchObject({ lat: 46.6, lng: 2.5, zoom: 6 });
});

test('out-of-range coordinates are dropped', () => {
  const none = { lat: null, lng: null, zoom: null };
  expect(parseQuery('?lat=120&lng=2&zoom=6')).toMatchObject(none);
  expect(parseQuery('?lat=-91&lng=2&zoom=6')).toMatchObject(none);
  expect(parseQuery('?lat=46&lng=200&zoom=6')).toMatchObject(none);
  expect(parseQuery('?lat=46&lng=2&zoom=40')).toMatchObject(none);
  expect(parseQuery('?lat=46&lng=2&zoom=-1')).toMatchObject(none);
  expect(parseQuery('?lat=-20.9&lng=55.4&zoom=9')).toMatchObject({ lat: -20.9, lng: 55.4, zoom: 9 });
});

test('numbers are rounded when written', () => {
  const s = { ...DEFAULT_STATE, lat: 46.600081234, lng: 4.9887349, zoom: 17.5 };
  expect(toQuery(s)).toBe('onglet=carte&filtre=tous&level=fra&lat=46.60008&lng=4.98873&zoom=17.5');
});

const parcel = 'level=parcelle&code=715220000B1249';

test('estimator inputs are read at parcel level', () => {
  expect(parseQuery(`?${parcel}&est=maison&surf=70&terrain=500&pieces=4&dpe=D`)).toMatchObject({
    est: 'maison', surf: 70, terrain: 500, nature: null, pieces: 4, dpe: 'D',
  });
  expect(parseQuery(`?${parcel}&est=terrain&terrain=820.5&nature=batir`)).toMatchObject({
    est: 'terrain', terrain: 820.5, nature: 'batir',
  });
});

test('estimator inputs are ignored away from a parcel', () => {
  expect(parseQuery('?level=commune&code=71522&est=maison&surf=70&dpe=D')).toMatchObject({
    est: null, surf: null, terrain: null, nature: null, pieces: null, dpe: null,
  });
});

test('bad estimator values are dropped one by one', () => {
  const p = (extra: string) => parseQuery(`?${parcel}&${extra}`);
  expect(p('est=chateau&surf=70')).toMatchObject({ est: null, surf: 70 });
  expect(p('surf=abc').surf).toBeNull();
  expect(p('surf=-5').surf).toBeNull();
  expect(p('surf=0').surf).toBeNull();
  expect(p('surf=1e9').surf).toBeNull();
  expect(p('terrain=-1').terrain).toBeNull();
  expect(p('pieces=2.5').pieces).toBeNull();
  expect(p('pieces=0').pieces).toBeNull();
  expect(p('dpe=Z').dpe).toBeNull();
  expect(p('dpe=d').dpe).toBe('D');
  expect(p('nature=foo').nature).toBeNull();
});

test('estimator inputs are written after the view, and only when set', () => {
  const link = `${q}&est=maison&surf=70&terrain=500&pieces=4&dpe=D`;
  expect(toQuery(parseQuery('?' + link))).toBe(link);
  expect(toQuery(parseQuery('?' + q))).toBe(q);
  expect(toQuery({ ...parseQuery('?' + q), est: 'terrain', terrain: 800, nature: 'autre' }))
    .toBe(`${q}&est=terrain&terrain=800&nature=autre`);
});

const GM = '71522000AB0001';
const GA = '71522000AB0002';
const GB = '71522000AC0003';

test('avec holds the other parcels of the property, cleaned', () => {
  expect(parseQuery(`?level=parcelle&code=${GM}&avec=${GA},junk,${GM}`).avec).toEqual([GA]);
  expect(parseQuery(`?level=parcelle&code=${GM}`).avec).toEqual([]);
});

test('avec is ignored outside parcel level', () => {
  expect(parseQuery(`?level=section&code=71522000AB&avec=${GA}`).avec).toEqual([]);
});

test('avec is written last, and only when not empty', () => {
  const s = parseQuery(`?${q}&est=terrain&avec=${GA},${GB}`.replace('715220000B1249', GM));
  expect(toQuery(s)).toBe(`${q}&est=terrain&avec=${GA},${GB}`.replace('715220000B1249', GM));
  expect(toQuery(parseQuery('?' + q))).toBe(q);
});
