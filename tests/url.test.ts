import { expect, test } from 'vitest';
import { DEFAULT_STATE, parseQuery, toQuery } from '../src/app/url';

const q = 'onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51';

test('parses the reference link', () => {
  expect(parseQuery('?' + q)).toEqual({
    onglet: 'carte', filtre: 'tous', level: 'parcelle', code: '715220000B1249',
    lat: 46.60008, lng: 4.98873, zoom: 17.51,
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

test('bad numbers become null', () => {
  expect(parseQuery('?lat=abc&lng=4&zoom=x')).toMatchObject({ lat: null, lng: 4, zoom: null });
  expect(parseQuery('?lat=&zoom=Infinity')).toMatchObject({ lat: null, zoom: null });
});

test('numbers are rounded when written', () => {
  const s = { ...DEFAULT_STATE, lat: 46.600081234, lng: 4.9887349, zoom: 17.5 };
  expect(toQuery(s)).toBe('onglet=carte&filtre=tous&level=fra&lat=46.60008&lng=4.98873&zoom=17.5');
});
