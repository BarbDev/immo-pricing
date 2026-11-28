import { expect, test } from 'vitest';
import type { Sale } from '../src/app/api';
import { byRating, bySize, cleanSales, rank, splitOwn, type Comparable, type Ranked } from '../src/app/estimate/comparables';

const P1 = '715220000B0001', P2 = '715220000B0002';
const row = (over: Partial<Sale>): Sale => ({
  id_mutation: 'M1', date_mutation: '2025-03-10', nature_mutation: 'Vente', valeur_fonciere: 180000,
  adresse_numero: null, adresse_suffixe: null, adresse_nom_voie: null, code_postal: null, nom_commune: 'X',
  id_parcelle: P1, type_local: null, surface_reelle_bati: null, nombre_pieces_principales: null,
  surface_terrain: null, nature_culture: null, longitude: 4.98, latitude: 46.6, lot1_numero: null, ...over,
} as Sale);
const house = (over: Partial<Sale> = {}) =>
  row({ type_local: 'Maison', surface_reelle_bati: 90, nombre_pieces_principales: 4, nature_culture: 'sols', surface_terrain: 500, ...over });
const flat = (over: Partial<Sale> = {}) =>
  row({ type_local: 'Appartement', surface_reelle_bati: 45, nombre_pieces_principales: 2, lot1_numero: '12', ...over });
const land = (over: Partial<Sale> = {}) => row({ nature_culture: 'prés', surface_terrain: 1000, ...over });

test('a sale delivered as repeated rows is one comparable with its price counted once', () => {
  const rows = [house(), row({ nature_culture: 'jardins', surface_terrain: 200 })];
  const out = cleanSales([...rows, ...rows, ...rows], 'maison');
  expect(out).toEqual([{
    id: 'M1', date: '2025-03-10', price: 180000, kind: 'maison', surface: 90, rooms: 4, land: 700,
    nature: null, parcel: P1, parcels: [P1], lat: 46.6, lng: 4.98,
  }]);
});

test('a house with an outbuilding is kept', () => {
  expect(cleanSales([house(), row({ type_local: 'Dépendance', surface_reelle_bati: 0 })], 'maison')).toHaveLength(1);
});

test('sales that are not exactly one home are dropped', () => {
  const shop = row({ type_local: 'Local industriel. commercial ou assimilé', surface_reelle_bati: 60 });
  expect(cleanSales([house(), shop], 'maison')).toEqual([]);
  expect(cleanSales([flat(), flat({ lot1_numero: '13', surface_reelle_bati: 30 })], 'appartement')).toEqual([]);
  expect(cleanSales([house(), house({ id_parcelle: P2 })], 'maison')).toEqual([]);
  expect(cleanSales([house(), flat()], 'maison')).toEqual([]);
});

test('non-sales and sales without a usable price or surface are dropped', () => {
  expect(cleanSales([house({ nature_mutation: 'Echange' })], 'maison')).toEqual([]);
  expect(cleanSales([house({ valeur_fonciere: null })], 'maison')).toEqual([]);
  expect(cleanSales([house({ valeur_fonciere: 0 })], 'maison')).toEqual([]);
  expect(cleanSales([house({ surface_reelle_bati: 0 })], 'maison')).toEqual([]);
  expect(cleanSales([house({ surface_reelle_bati: null })], 'maison')).toEqual([]);
});

test('only the requested kind is returned', () => {
  expect(cleanSales([house()], 'appartement')).toEqual([]);
  expect(cleanSales([flat()], 'appartement')).toMatchObject([{ kind: 'appartement', surface: 45, rooms: 2, land: null }]);
  expect(cleanSales([house()], 'terrain')).toEqual([]);
});

test('a flat sold with land on another parcel is dropped', () => {
  expect(cleanSales([flat(), land({ id_parcelle: P2 })], 'appartement')).toEqual([]);
  expect(cleanSales([flat({ nature_culture: 'sols', surface_terrain: 300 })], 'appartement')).toHaveLength(1);
});

test('land-only sales become terrain comparables with their total area', () => {
  expect(cleanSales([land({ nature_culture: 'terrains à bâtir', surface_terrain: 800 })], 'terrain'))
    .toMatchObject([{ kind: 'terrain', surface: 800, nature: 'batir', rooms: null, land: 800, parcel: P1 }]);
  const two = [land(), land({ id_parcelle: P2, nature_culture: 'terres', surface_terrain: 500 })];
  expect(cleanSales([...two, ...two], 'terrain')).toMatchObject([{ surface: 1500, nature: 'autre' }]);
});

test('land of mixed nature, or with no area, is dropped', () => {
  expect(cleanSales([land({ nature_culture: 'terrains à bâtir' }), land({ id_parcelle: P2, nature_culture: 'terres' })], 'terrain')).toEqual([]);
  expect(cleanSales([row({})], 'terrain')).toEqual([]);
  expect(cleanSales([land({ surface_terrain: 0 })], 'terrain')).toEqual([]);
});

test('land without a stated nature counts as "autre"', () => {
  expect(cleanSales([land({ nature_culture: null })], 'terrain')).toMatchObject([{ nature: 'autre', surface: 1000 }]);
});

test('several sales are kept apart', () => {
  const out = cleanSales([house(), house({ id_mutation: 'M2', valeur_fonciere: 99000, id_parcelle: P2 })], 'maison');
  expect(out.map((c) => [c.id, c.price])).toEqual([['M1', 180000], ['M2', 99000]]);
});

const comp = (over: Partial<Comparable>): Comparable => ({
  id: 'x', date: '2025-01-01', price: 100000, kind: 'maison', surface: 100, rooms: null, land: null,
  nature: null, parcel: P1, parcels: [over.parcel ?? P1], lat: 46.6, lng: 4.98, ...over,
});
const sized = (list: number[]) => list.map((surface, i) => comp({ id: String(i), surface }));

test('bySize keeps surfaces within 30 %', () => {
  const r = bySize(sized([50, 69, 70, 80, 90, 100, 130, 131]), 100);
  expect(r.items.map((c) => c.surface)).toEqual([70, 80, 90, 100, 130]);
  expect(r.widened).toBe(false);
});

test('bySize widens to 50 % when fewer than five remain', () => {
  const r = bySize(sized([49, 50, 60, 80, 90, 100, 150, 151]), 100);
  expect(r.items.map((c) => c.surface)).toEqual([50, 60, 80, 90, 100, 150]);
  expect(r.widened).toBe(true);
});

test('rank orders by distance then recency, unknown positions last', () => {
  const origin = { lat: 46.6, lng: 4.98 };
  const out = rank([
    comp({ id: 'far', lat: 46.61 }),
    comp({ id: 'nowhere', lat: null, lng: null }),
    comp({ id: 'near-old', lat: 46.601, date: '2022-01-01' }),
    comp({ id: 'near-new', lat: 46.601, date: '2025-06-01' }),
    comp({ id: 'here' }),
  ], origin);
  expect(out.map((c) => c.id)).toEqual(['here', 'near-new', 'near-old', 'far', 'nowhere']);
  expect(out[0].distance).toBe(0);
  expect(out[1].distance! / 111.2).toBeCloseTo(1, 1);
  expect(out[4].distance).toBeNull();
});

test('rank keeps the 30 best by default and honours a limit', () => {
  const many = Array.from({ length: 40 }, (_, i) => comp({ id: String(i), lat: 46.6 + i * 0.001 }));
  expect(rank(many, { lat: 46.6, lng: 4.98 })).toHaveLength(30);
  expect(rank(many, { lat: 46.6, lng: 4.98 }, 2).map((c) => c.id)).toEqual(['0', '1']);
});

const ranked = (over: Partial<Ranked>): Ranked => ({ ...comp(over), distance: 0, ...over });

test('splitOwn sets aside past sales of the selected house or plot, never of a flat', () => {
  const list = [ranked({ id: 'a', parcel: P1 }), ranked({ id: 'b', parcel: P2 })];
  expect(splitOwn(list, [P1], 'maison')).toEqual({ own: [list[0]], others: [list[1]] });
  expect(splitOwn(list, [P1], 'terrain').own).toEqual([list[0]]);
  expect(splitOwn(list, [P1], 'appartement')).toEqual({ own: [], others: list });
});

test('byRating keeps comparables within one class of the target', () => {
  const list = ['P1', 'P2', 'P3', 'P4', 'P5'].map((parcel) => ranked({ id: parcel, parcel }));
  const classes = { P1: ['C'], P2: ['F'], P3: [], P4: ['A', 'E'] };
  expect(byRating(list, classes, 'D').map((c) => c.id)).toEqual(['P1', 'P4']);
  expect(byRating(list, classes, 'G').map((c) => c.id)).toEqual(['P2']);
});

test('a land sale over several parcels lists them all, and is "own" from any of them', () => {
  const two = [land(), land({ id_parcelle: P2, nature_culture: 'terres', surface_terrain: 500 })];
  const [sale] = cleanSales(two, 'terrain');
  expect(sale.parcels).toEqual([P1, P2]);
  const list = [{ ...sale, distance: 0 }];
  expect(splitOwn(list, [P2], 'terrain').own).toHaveLength(1);
  expect(splitOwn(list, [P1], 'terrain').own).toHaveLength(1);
  expect(splitOwn(list, ['715220000B0003'], 'terrain').own).toHaveLength(0);
});

test('splitOwn treats sales on any parcel of the property as own', () => {
  const P3 = '715220000B0003';
  const homes = [ranked({ id: 'a', parcel: P2 }), ranked({ id: 'b', parcel: P3 })];
  expect(splitOwn(homes, [P1, P2], 'maison')).toEqual({ own: [homes[0]], others: [homes[1]] });
  expect(splitOwn(homes, [P1], 'maison').own).toEqual([]);
  expect(splitOwn(homes, [P1, P2], 'appartement').own).toEqual([]);
  const plots = [ranked({ id: 'c', kind: 'terrain', parcel: P3, parcels: [P3, P2] })];
  expect(splitOwn(plots, [P1, P2], 'terrain').own).toHaveLength(1);
  expect(splitOwn(plots, [P1], 'terrain').own).toHaveLength(0);
});
