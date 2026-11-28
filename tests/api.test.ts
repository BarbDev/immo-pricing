import { beforeEach, expect, test, vi } from 'vitest';
import * as api from '../src/app/api';

const DVF = 'https://dvf-api.data.gouv.fr';
let routes: Record<string, () => Response | Promise<Response>>;
let calls: string[];

const json = (body: unknown, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  routes = {};
  calls = [];
  api.clearCache();
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    const route = routes[url];
    if (!route) return new Response('not found', { status: 404 });
    return route();
  });
});

test('series unwraps the data envelope for each level', async () => {
  routes[`${DVF}/section/715220000B`] = json({ data: [{ c: '715220000B', d: '2021-07' }] });
  routes[`${DVF}/nation/mois`] = json({ data: [{ c: 'nation' }] });
  routes[`${DVF}/departement/71`] = json({ data: [{ c: '71' }] });
  routes[`${DVF}/commune/71522`] = json({ data: [{ c: '71522' }] });
  expect(await api.series('section', '715220000B')).toEqual([{ c: '715220000B', d: '2021-07' }]);
  expect(await api.series('fra', '')).toEqual([{ c: 'nation' }]);
  expect(await api.series('departement', '71')).toEqual([{ c: '71' }]);
  expect(await api.series('commune', '71522')).toEqual([{ c: '71522' }]);
});

test('series for a parcel is its section series', async () => {
  routes[`${DVF}/section/715220000B`] = json({ data: [{ c: '715220000B' }] });
  expect(await api.series('parcelle', '715220000B1249')).toEqual([{ c: '715220000B' }]);
});

test('children picks the endpoint for the level', async () => {
  routes[`${DVF}/epci`] = json({ data: [{ c: 'E' }] });
  routes[`${DVF}/departement/71/communes`] = json({ data: [{ c: '71522' }] });
  routes[`${DVF}/commune/71522/sections`] = json({ data: [{ c: '715220000B' }] });
  expect(await api.children('fra', '')).toEqual([{ c: 'E' }]);
  expect(await api.children('departement', '71')).toEqual([{ c: '71522' }]);
  expect(await api.children('commune', '71522')).toEqual([{ c: '715220000B' }]);
});

test('children below commune is null without fetching', async () => {
  expect(await api.children('section', '715220000B')).toBeNull();
  expect(await api.children('parcelle', '715220000B1249')).toBeNull();
  expect(calls).toEqual([]);
});

test('distribution uses "nation" for France and the section for a parcel', async () => {
  routes[`${DVF}/distribution/nation`] = json({ code_geo: 'nation' });
  routes[`${DVF}/distribution/715220000B`] = json({ code_geo: '715220000B' });
  expect(await api.distribution('fra', '')).toEqual({ code_geo: 'nation' });
  expect(await api.distribution('parcelle', '715220000B1249')).toEqual({ code_geo: '715220000B' });
});

test('sectionSales splits the parcel id into commune and section', async () => {
  routes[`${DVF}/mutations/71522/0000B`] = json({ data: [{ id_mutation: 'x' }] });
  expect(await api.sectionSales('715220000B1249')).toEqual([{ id_mutation: 'x' }]);
});

test('dpeCopro unwraps data', async () => {
  routes[`${DVF}/dpe-copro/715220000B1249`] = json({ data: { dpe: [], copro: [{ a: 1 }] } });
  expect(await api.dpeCopro('715220000B1249')).toEqual({ dpe: [], copro: [{ a: 1 }] });
});

test('salesPage and csvUrl build the table endpoints', async () => {
  routes[`${DVF}/dvf?com=71522&page=2`] = json({ data: [{ id_mutation: 'y' }] });
  expect(await api.salesPage('com', '71522', 2)).toEqual([{ id_mutation: 'y' }]);
  expect(api.csvUrl('com', '71522')).toBe(`${DVF}/dvf/csv/?com=71522`);
});

test('a URL is fetched once', async () => {
  routes[`${DVF}/epci`] = json({ data: [] });
  await api.children('fra', '');
  await api.children('fra', '');
  expect(calls).toEqual([`${DVF}/epci`]);
});

test('concurrent calls share one request', async () => {
  routes[`${DVF}/epci`] = json({ data: [] });
  await Promise.all([api.children('fra', ''), api.children('fra', '')]);
  expect(calls.length).toBe(1);
});

test('failures resolve null and are retried next time', async () => {
  const url = `${DVF}/departement/71`;
  routes[url] = json({ error: 'boom' }, 500);
  expect(await api.series('departement', '71')).toBeNull();
  routes[url] = () => { throw new TypeError('network down'); };
  expect(await api.series('departement', '71')).toBeNull();
  routes[url] = () => new Response('<html>oops</html>', { status: 200 });
  expect(await api.series('departement', '71')).toBeNull();
  routes[url] = json({ data: [{ c: '71' }] });
  expect(await api.series('departement', '71')).toEqual([{ c: '71' }]);
  expect(calls.length).toBe(4);
});

test('an envelope without a data array is no data', async () => {
  routes[`${DVF}/departement/71`] = json({ message: 'nope' });
  expect(await api.series('departement', '71')).toBeNull();
});

test('latest drops results of superseded calls', async () => {
  const resolvers: ((v: string) => void)[] = [];
  const slow = api.latest((_: string) => new Promise<string>((r) => resolvers.push(r)));
  const first = slow('a');
  const second = slow('b');
  resolvers[1]('B');
  resolvers[0]('A');
  expect(await first).toBeUndefined();
  expect(await second).toBe('B');
});

const GEOPF = 'https://data.geopf.fr/geocodage';

test('searchPlaces maps communes, addresses and départements', async () => {
  routes[`${GEOPF}/search/?q=simandre&limit=6`] = json({
    features: [
      { geometry: { coordinates: [4.987015, 46.611148] },
        properties: { label: 'Simandre', type: 'municipality', citycode: '71522', context: '71, Saône-et-Loire' } },
      { geometry: { coordinates: [2.36041, 48.8555] },
        properties: { label: '10 Rue de Rivoli 75004 Paris', type: 'housenumber', citycode: '75104' } },
    ],
  });
  routes['https://geo.api.gouv.fr/departements?nom=simandre&fields=nom,code&limit=2'] =
    json([{ nom: 'Saône-et-Loire', code: '71' }]);
  expect(await api.searchPlaces('simandre')).toEqual([
    { label: 'Saône-et-Loire (71)', kind: 'departement', level: 'departement', code: '71', lat: null, lng: null },
    { label: 'Simandre (71)', kind: 'commune', level: 'commune', code: '71522', lat: 46.611148, lng: 4.987015 },
    { label: '10 Rue de Rivoli 75004 Paris', kind: 'adresse', level: 'commune', code: '75104', lat: 48.8555, lng: 2.36041 },
  ]);
});

test('searchPlaces maps Paris, Lyon and Marseille as a whole to their département', async () => {
  routes[`${GEOPF}/search/?q=paris&limit=6`] = json({
    features: [{ geometry: { coordinates: [2.347, 48.859] },
      properties: { label: 'Paris', type: 'municipality', citycode: '75056' } }],
  });
  const places = await api.searchPlaces('paris');
  expect(places[0]).toMatchObject({ kind: 'commune', level: 'departement', code: '75' });
});

test('searchPlaces drops a commune whose code is not an INSEE code', async () => {
  routes[`${GEOPF}/search/?q=odd&limit=6`] = json({
    features: [
      { geometry: { coordinates: [2, 48] }, properties: { label: 'Proto', type: 'municipality', citycode: 'constructor' } },
      { geometry: { coordinates: [2, 48] }, properties: { label: 'Path', type: 'municipality', citycode: '71/../x' } },
    ],
  });
  expect(await api.searchPlaces('odd')).toEqual([]);
});

test('searchPlaces drops a département whose code is not a département code', async () => {
  routes['https://geo.api.gouv.fr/departements?nom=odd&fields=nom,code&limit=2'] =
    json([{ nom: 'Bad', code: '71/../x' }, { nom: 'Saône-et-Loire', code: '71' }]);
  expect(await api.searchPlaces('odd')).toEqual([
    { label: 'Saône-et-Loire (71)', kind: 'departement', level: 'departement', code: '71', lat: null, lng: null },
  ]);
});

test('searchPlaces looks a parcel id up in the parcel index', async () => {
  routes[`${GEOPF}/search?index=parcel&q=715220000B1249&limit=1`] = json({
    features: [{ geometry: { coordinates: [4.988055, 46.608616] },
      properties: { id: '715220000B1249', city: 'Simandre' } }],
  });
  expect(await api.searchPlaces(' 715220000b1249 ')).toEqual([
    { label: 'Parcelle 715220000B1249 — Simandre', kind: 'parcelle', level: 'parcelle',
      code: '715220000B1249', lat: 46.608616, lng: 4.988055 },
  ]);
});

test('searchPlaces returns [] when everything fails', async () => {
  expect(await api.searchPlaces('nowhere')).toEqual([]);
});

test('communeAt returns the commune under a point', async () => {
  routes['https://geo.api.gouv.fr/communes?lat=46.6&lon=4.98&fields=nom,code,codeDepartement'] =
    json([{ nom: 'Simandre', code: '71522', codeDepartement: '71' }]);
  expect(await api.communeAt(46.6, 4.98)).toEqual({ code: '71522', nom: 'Simandre', dep: '71' });
  expect(await api.communeAt(0, 0)).toBeNull();
});

test('communesOf and cadastreList hit their endpoints', async () => {
  routes['https://geo.api.gouv.fr/departements/71/communes?fields=nom,code'] = json([{ nom: 'Simandre', code: '71522' }]);
  routes['https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/71522/geojson/sections'] =
    json({ type: 'FeatureCollection', features: [] });
  expect(await api.communesOf('71')).toEqual([{ nom: 'Simandre', code: '71522' }]);
  expect(await api.cadastreList('71522', 'sections')).toEqual({ type: 'FeatureCollection', features: [] });
});

const CADASTRE = 'https://cadastre.data.gouv.fr/bundler/cadastre-etalab';
const communeCentre = () => {
  routes['https://geo.api.gouv.fr/communes/71522?fields=centre'] =
    json({ centre: { type: 'Point', coordinates: [4.9833, 46.6124] }, code: '71522' });
};

test('locate finds the centre of a commune', async () => {
  communeCentre();
  expect(await api.locate('commune', '71522')).toEqual({ lat: 46.6124, lng: 4.9833, exact: true });
});

test('locate uses the chef-lieu for a département', async () => {
  routes['https://geo.api.gouv.fr/departements/71?fields=chefLieu'] = json({ code: '71', chefLieu: '71270' });
  routes['https://geo.api.gouv.fr/communes/71270?fields=centre'] =
    json({ centre: { type: 'Point', coordinates: [4.83, 46.3] } });
  expect(await api.locate('departement', '71')).toEqual({ lat: 46.3, lng: 4.83, exact: true });
});

test('locate puts a section at the centre of its own outline, not of its commune', async () => {
  communeCentre();
  routes[`${CADASTRE}/communes/71522/geojson/sections`] = json({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { id: '715220000A' }, geometry: { type: 'Polygon', coordinates: [[[4.9, 46.5], [4.91, 46.5], [4.91, 46.51], [4.9, 46.5]]] } },
      { type: 'Feature', properties: { id: '715220000B' }, geometry: { type: 'MultiPolygon', coordinates: [[[[5, 46.6], [5.02, 46.6], [5.02, 46.64], [5, 46.6]]]] } },
    ],
  });
  const p = await api.locate('section', '715220000B');
  expect(p?.lat).toBeCloseTo(46.62, 9);
  expect(p?.lng).toBeCloseTo(5.01, 9);
  expect(p?.exact).toBe(true);
});

test('locate says so when a section is only placed at its commune centre', async () => {
  communeCentre();
  expect(await api.locate('section', '715220000B')).toEqual({ lat: 46.6124, lng: 4.9833, exact: false });
});

test('locate uses the parcel index for a parcel', async () => {
  routes[`${GEOPF}/search?index=parcel&q=715220000B1249&limit=1`] = json({
    features: [{ geometry: { coordinates: [4.988, 46.608] }, properties: { id: '715220000B1249' } }],
  });
  expect(await api.locate('parcelle', '715220000B1249')).toEqual({ lat: 46.608, lng: 4.988, exact: true });
});

test('locate puts a parcel the index does not know where one of its own sales is', async () => {
  communeCentre();
  routes[`${DVF}/mutations/71522/0000B`] = json({ data: [
    { id_parcelle: '715220000B0001', latitude: 46.7, longitude: 5.1 },
    { id_parcelle: '715220000B9999', latitude: null, longitude: null },
    { id_parcelle: '715220000B9999', latitude: 46.605, longitude: 4.991 },
  ] });
  expect(await api.locate('parcelle', '715220000B9999')).toEqual({ lat: 46.605, lng: 4.991, exact: true });
});

test('locate says so when a parcel is only placed at its commune centre', async () => {
  communeCentre();
  expect(await api.locate('parcelle', '715220000B9999')).toEqual({ lat: 46.6124, lng: 4.9833, exact: false });
});

test('locate is null for France and on failure', async () => {
  expect(await api.locate('fra', '')).toBeNull();
  expect(await api.locate('commune', '99999')).toBeNull();
});

test('the large cadastre parcel list is not kept in the cache', async () => {
  const url = 'https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/71522/geojson/parcelles';
  routes[url] = json({ type: 'FeatureCollection', features: [] });
  await api.cadastreList('71522', 'parcelles');
  await api.cadastreList('71522', 'parcelles');
  expect(calls).toEqual([url, url]);
});

test('dpeClasses reports the distinct energy classes of each parcel once', async () => {
  const dpe = (list: (string | null)[]) => json({ data: { dpe: list.map((c) => ({ classe_bilan_dpe: c })), copro: [] } });
  routes[`${DVF}/dpe-copro/P1`] = dpe(['C', 'C']);
  routes[`${DVF}/dpe-copro/P2`] = json({ error: 'boom' }, 500);
  routes[`${DVF}/dpe-copro/P3`] = dpe([null, 'B', 'A']);
  const got: Record<string, string[]> = {};
  await api.dpeClasses(['P1', 'P2', 'P1', 'P3'], (parcel, classes) => { got[parcel] = classes; });
  expect(got).toEqual({ P1: ['C'], P2: [], P3: ['A', 'B'] });
  expect(calls.filter((u) => u.endsWith('/P1'))).toHaveLength(1);
});

test('dpeClasses never has more than four requests in flight', async () => {
  let inFlight = 0;
  let peak = 0;
  vi.stubGlobal('fetch', async () => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight -= 1;
    return new Response(JSON.stringify({ data: { dpe: [], copro: [] } }));
  });
  const seen: string[] = [];
  await api.dpeClasses(Array.from({ length: 10 }, (_, i) => `Q${i}`), (p) => seen.push(p));
  expect(peak).toBe(4);
  expect(seen).toHaveLength(10);
});

test('parcelPoint is the exact parcel position or null, never a fallback', async () => {
  routes[`${GEOPF}/search?index=parcel&q=715220000B1249&limit=1`] = json({
    features: [{ geometry: { coordinates: [4.988, 46.608] }, properties: { id: '715220000B1249' } }],
  });
  routes['https://geo.api.gouv.fr/communes/71522?fields=centre'] = json({ centre: { type: 'Point', coordinates: [4.98, 46.61] } });
  expect(await api.parcelPoint('715220000B1249')).toEqual({ lat: 46.608, lng: 4.988 });
  expect(await api.parcelPoint('715220000B9999')).toBeNull();
});
