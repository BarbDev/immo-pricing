import { expect, test } from 'vitest';
import type { Sale } from '../src/app/api';
import { forParcel, groupSales, linkCards, matchesFiltre, otherParcels, saleScope } from '../src/app/panel/sales';

const base = {
  nature_mutation: 'Vente', adresse_numero: 12, adresse_suffixe: null, adresse_nom_voie: 'RUE DU BIEF',
  code_postal: '71290', nom_commune: 'Simandre', type_local: null, surface_reelle_bati: null,
  nombre_pieces_principales: null, surface_terrain: null, nature_culture: null,
} as const;
const P226 = '715220000B0226', P227 = '715220000B0227', P1249 = '715220000B1249';

const rows = [
  { ...base, id_mutation: 'A', date_mutation: '2026-03-27', valeur_fonciere: 10987, id_parcelle: P226,
    type_local: 'Maison', surface_reelle_bati: 90, nombre_pieces_principales: 4, nature_culture: 'sols', surface_terrain: 500 },
  { ...base, id_mutation: 'A', date_mutation: '2026-03-27', valeur_fonciere: 10987, id_parcelle: P227,
    nature_culture: 'prés', surface_terrain: 500 },
  { ...base, id_mutation: 'A', date_mutation: '2026-03-27', valeur_fonciere: 10987, id_parcelle: P227,
    nature_culture: 'prés', surface_terrain: 500 },
  { ...base, id_mutation: 'B', date_mutation: '2024-01-10', valeur_fonciere: 80000, id_parcelle: P1249,
    type_local: 'Appartement', surface_reelle_bati: 45, nombre_pieces_principales: 2 },
  { ...base, id_mutation: 'C', date_mutation: '2025-06-01', valeur_fonciere: null, id_parcelle: P1249,
    adresse_numero: null, adresse_nom_voie: null, code_postal: null,
    type_local: 'Local industriel. commercial ou assimilé', surface_reelle_bati: 200 },
] as Sale[];

test('groupSales makes one mutation per id, newest first', () => {
  const ms = groupSales(rows);
  expect(ms.map((m) => m.id)).toEqual(['A', 'C', 'B']);
});

test('a mutation counts its price once and lists each parcel once', () => {
  const a = groupSales(rows)[0];
  expect(a.price).toBe(10987);
  expect(a.date).toBe('2026-03-27');
  expect(a.nature).toBe('Vente');
  expect(a.parcels).toEqual([P226, P227]);
});

test('built lots and land are separated and duplicates removed', () => {
  const a = groupSales(rows)[0];
  expect(a.lots).toEqual([{ type: 'Maison', surface: 90, rooms: 4 }]);
  expect(a.land).toEqual([{ nature: 'sols', surface: 500 }, { nature: 'prés', surface: 500 }]);
});

test('address is assembled from its parts, empty when unknown', () => {
  const [a, c] = groupSales(rows);
  expect(a.address).toBe('12 RUE DU BIEF, 71290 Simandre');
  expect(c.address).toBe('Simandre');
  expect(c.price).toBeNull();
});

test('groupSales of nothing is empty', () => {
  expect(groupSales([])).toEqual([]);
});

test('forParcel keeps the sales involving a parcel', () => {
  const ms = groupSales(rows);
  expect(forParcel(ms, P1249).map((m) => m.id)).toEqual(['C', 'B']);
  expect(forParcel(ms, P226).map((m) => m.id)).toEqual(['A']);
});

test('otherParcels lists the parcels sold together with this one', () => {
  const ms = groupSales(rows);
  expect(otherParcels(forParcel(ms, P226), P226)).toEqual([P227]);
  expect(otherParcels(forParcel(ms, P1249), P1249)).toEqual([]);
  expect(otherParcels([], P226)).toEqual([]);
});

test('matchesFiltre looks at the kind of property sold', () => {
  const [a, c, b] = groupSales(rows);
  expect(matchesFiltre(a, 'maison')).toBe(true);
  expect(matchesFiltre(a, 'appartement')).toBe(false);
  expect(matchesFiltre(b, 'appartement')).toBe(true);
  expect(matchesFiltre(c, 'local')).toBe(true);
  expect(matchesFiltre(c, 'maison')).toBe(false);
  expect(matchesFiltre(b, 'tous')).toBe(true);
  expect(matchesFiltre(a, 'tous')).toBe(true);
});

test('linkCards builds the six outbound links', () => {
  const cards = linkCards({ commune: '71522', communeName: 'Simandre', lat: 46.60008, lng: 4.98873, bnbId: null });
  expect(cards.map((c) => c.label)).toEqual([
    'Connexion internet (ARCEP)', 'Risques (Géorisques)', "Urbanisme (Géoportail de l'urbanisme)",
    'Rénovation énergétique (Go Rénove)', 'Accessibilité (Acceslibre)', 'Registre des copropriétés',
  ]);
  const href = Object.fromEntries(cards.map((c) => [c.label, c.href]));
  expect(href['Connexion internet (ARCEP)']).toBe('https://maconnexioninternet.arcep.fr/?lat=46.60008&lng=4.98873&zoom=17&mode=normal');
  expect(href['Risques (Géorisques)']).toContain('codeInsee=71522');
  expect(href['Risques (Géorisques)']).toContain('city=Simandre');
  expect(href["Urbanisme (Géoportail de l'urbanisme)"]).toBe('https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&zoom=17&lon=4.98873&lat=46.60008');
  expect(href['Rénovation énergétique (Go Rénove)']).toBe('https://particulier.gorenove.fr/');
  expect(href['Accessibilité (Acceslibre)']).toContain('code=71522');
});

test('linkCards deep-links Go Rénove when the building is known and encodes names', () => {
  const cards = linkCards({ commune: '2A004', communeName: "L'Île & Co", lat: 1, lng: 2, bnbId: 'bdnb-bg-X' });
  expect(cards[3].href).toBe('https://particulier.gorenove.fr/map?bnb_id=bdnb-bg-X');
  expect(cards[1].href).toContain("city=L'%C3%8Ele%20%26%20Co");
});

test('saleScope: a sale of several parcels names the others; a sale without the main parcel names the ones it concerns', () => {
  const M = '71522000AB0001', A = '71522000AB0002', B = '71522000AC0003';
  expect(saleScope([M], M, [M, A])).toEqual({ others: [], via: [] });
  expect(saleScope([M, B], M, [M, A])).toEqual({ others: [B], via: [] });
  expect(saleScope([A], M, [M, A])).toEqual({ others: [], via: [A] });
  expect(saleScope([A, B], M, [M, A])).toEqual({ others: [B], via: [A] });
});
