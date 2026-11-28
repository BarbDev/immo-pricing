import { expect, test } from 'vitest';
import type { FeatureCollection } from 'geojson';
import type { Sale } from '../src/app/api';
import type { Inputs } from '../src/app/estimate/inputs';
import { loadComparables, type Sources } from '../src/app/estimate/load';

const COMMUNE = '71522';
const sec = (n: number) => `${COMMUNE}000${String.fromCharCode(65 + n)}${n}`.slice(0, 10); // 71522000A0 …
const OWN = sec(0);
const PARCEL = `${OWN}0001`;
const origin = { lat: 46.6, lng: 5.0 };

let saleNo = 0;
const houseSale = (section: string, over: Partial<Sale> = {}): Sale => ({
  id_mutation: `S${saleNo++}`, date_mutation: '2025-01-10', nature_mutation: 'Vente', valeur_fonciere: 200000,
  adresse_numero: null, adresse_suffixe: null, adresse_nom_voie: null, code_postal: null, nom_commune: 'X',
  id_parcelle: `${section}0999`, type_local: 'Maison', surface_reelle_bati: 100, nombre_pieces_principales: 4,
  surface_terrain: null, nature_culture: null, longitude: 5.0, latitude: 46.6, ...over,
} as Sale);
const landSale = (section: string, nature: string): Sale =>
  houseSale(section, { type_local: null, surface_reelle_bati: null, nombre_pieces_principales: null, nature_culture: nature, surface_terrain: 1000 });
const houses = (section: string, n: number, over: Partial<Sale> = {}) => Array.from({ length: n }, () => houseSale(section, over));

// Outlines: section i sits i × 0.01° east of the origin, so distance order is 0, 1, 2…
const outlinesFor = (n: number): FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: n }, (_, i) => ({
    type: 'Feature', properties: { id: sec(i) },
    geometry: { type: 'Polygon', coordinates: [[[5 + i * 0.01, 46.6], [5 + i * 0.01 + 0.005, 46.6], [5 + i * 0.01, 46.605], [5 + i * 0.01, 46.6]]] },
  })),
} as FeatureCollection);

function sources(bySection: Record<string, Sale[] | null>, total = 40, outlines: FeatureCollection | null = outlinesFor(40)) {
  const fetched: string[] = [];
  const src: Sources = {
    sectionSales: async (s) => { fetched.push(s); return s in bySection ? bySection[s] : []; },
    sectionIds: async () => Array.from({ length: total }, (_, i) => sec(i)),
    outlines: async () => outlines,
  };
  return { src, fetched };
}
const house: Inputs = { kind: 'maison', surface: 100, land: null, nature: null, rooms: null, dpe: null };

test('stops at the own section when it has enough comparables', async () => {
  const { src, fetched } = sources({ [OWN]: houses(OWN, 14) });
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(fetched).toEqual([OWN]);
  expect(r.comparables).toHaveLength(14);
  expect(r.sections).toBe(1);
  expect(r.widened).toBe(false);
});

test('widens to the nearest sections, in order, until there are twelve', async () => {
  const { src, fetched } = sources({ [OWN]: houses(OWN, 3), [sec(1)]: houses(sec(1), 5), [sec(2)]: houses(sec(2), 5), [sec(3)]: houses(sec(3), 5) });
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(fetched).toEqual([OWN, sec(1), sec(2)]);
  expect(r.comparables).toHaveLength(13);
  expect(r.sections).toBe(3);
});

test('gives up after eight sections for homes, thirty for land', async () => {
  const a = sources({});
  await loadComparables(a.src, PARCEL, origin, house);
  expect(a.fetched).toHaveLength(8);
  const b = sources({});
  await loadComparables(b.src, PARCEL, origin, { ...house, kind: 'terrain', surface: 1000, nature: 'autre' });
  expect(b.fetched).toHaveLength(30);
});

test('without outlines only the own section is searched', async () => {
  const { src, fetched } = sources({ [OWN]: houses(OWN, 2) }, 40, null);
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(fetched).toEqual([OWN]);
  expect(r.comparables).toHaveLength(2);
});

test('a section that fails to load is skipped', async () => {
  const { src, fetched } = sources({ [OWN]: null, [sec(1)]: houses(sec(1), 12) });
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(fetched).toEqual([OWN, sec(1)]);
  expect(r.comparables).toHaveLength(12);
});

test('past sales of the selected house are set aside as its own', async () => {
  const { src } = sources({ [OWN]: [...houses(OWN, 12), houseSale(OWN, { id_parcelle: PARCEL })] });
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(r.own).toHaveLength(1);
  expect(r.comparables).toHaveLength(12);
  expect(r.comparables.every((c) => c.parcel !== PARCEL)).toBe(true);
});

test('own sales are kept whatever their size', async () => {
  const { src } = sources({ [OWN]: [houseSale(OWN, { id_parcelle: PARCEL, surface_reelle_bati: 300 })] });
  expect((await loadComparables(src, PARCEL, origin, house)).own).toHaveLength(1);
});

test('building land only compares with building land', async () => {
  const mixed = [...Array.from({ length: 6 }, () => landSale(OWN, 'terrains à bâtir')), ...Array.from({ length: 9 }, () => landSale(OWN, 'prés'))];
  const { src } = sources({ [OWN]: mixed }, 1, outlinesFor(1));
  const batir = await loadComparables(src, PARCEL, origin, { ...house, kind: 'terrain', surface: 1000, nature: 'batir' });
  expect(batir.comparables).toHaveLength(6);
  const autre = await loadComparables(src, PARCEL, origin, { ...house, kind: 'terrain', surface: 1000, nature: 'autre' });
  expect(autre.comparables).toHaveLength(9);
});

test('size tolerance widens when too few are close in size', async () => {
  const { src } = sources({ [OWN]: [...houses(OWN, 3), ...houses(OWN, 4, { surface_reelle_bati: 145 })] }, 1, outlinesFor(1));
  const r = await loadComparables(src, PARCEL, origin, house);
  expect(r.widened).toBe(true);
  expect(r.comparables).toHaveLength(7);
});

test('at most thirty comparables are kept', async () => {
  const { src } = sources({ [OWN]: houses(OWN, 50) });
  expect((await loadComparables(src, PARCEL, origin, house)).comparables).toHaveLength(30);
});

test('land: every section is loaded before judging, so a sale split across sections is seen whole', async () => {
  const split = (section: string, parcelNo: string, area: number): Sale =>
    ({ ...landSale(section, 'prés'), id_mutation: 'SPLIT', valeur_fonciere: 30000, id_parcelle: `${section}${parcelNo}`, surface_terrain: area });
  const fill = Array.from({ length: 14 }, () => landSale(OWN, 'prés'));
  const { src, fetched } = sources({ [OWN]: [...fill, split(OWN, '0500', 1000)], [sec(1)]: [split(sec(1), '0600', 29000)] }, 3, outlinesFor(3));
  const r = await loadComparables(src, PARCEL, origin, { ...house, kind: 'terrain', surface: 1000, nature: 'autre' });
  expect(fetched).toEqual([OWN, sec(1), sec(2)]);
  // 30 000 m² in all: far from 1 000 m², so it is not a comparable (seen from one section it looked like 1 000 m² at 30 €/m²)
  expect(r.comparables.map((c) => c.id)).not.toContain('SPLIT');
  expect(r.comparables).toHaveLength(14);
});

test('land: a house sale whose land lies in another section is not mistaken for a land sale', async () => {
  const deed = { id_mutation: 'HOUSE', valeur_fonciere: 240000 };
  const { src } = sources({
    [OWN]: [{ ...landSale(OWN, 'prés'), ...deed }, ...Array.from({ length: 6 }, () => landSale(OWN, 'prés'))],
    [sec(1)]: [{ ...houseSale(sec(1)), ...deed }],
  }, 2, outlinesFor(2));
  const r = await loadComparables(src, PARCEL, origin, { ...house, kind: 'terrain', surface: 1000, nature: 'autre' });
  expect(r.comparables.map((c) => c.id)).not.toContain('HOUSE');
  expect(r.comparables).toHaveLength(6);
});

test('a sale on another parcel of the property is own, not a comparable', async () => {
  const other = `${OWN}0002`;
  const rows = [...houses(OWN, 6), houseSale(OWN, { id_parcelle: other })];
  const alone = await loadComparables(sources({ [OWN]: rows }).src, PARCEL, origin, house);
  expect(alone.own).toHaveLength(0);
  const grouped = await loadComparables(sources({ [OWN]: rows }).src, PARCEL, origin, house, [PARCEL, other]);
  expect(grouped.own).toHaveLength(1);
  expect(grouped.comparables).toHaveLength(alone.comparables.length - 1);
});
