import type { Sale } from '../api';
import type { Filtre } from '../codes';

/** One sale (a DVF "mutation"), assembled from its rows. */
export interface Mutation {
  id: string;
  date: string;
  nature: string;
  price: number | null;
  address: string;
  parcels: string[];
  /** Built property sold: houses, flats, premises, outbuildings. */
  lots: { type: string; surface: number | null; rooms: number | null }[];
  land: { nature: string; surface: number }[];
}

function addressOf(r: Sale): string {
  const street = [[r.adresse_numero, r.adresse_suffixe].filter((x) => x != null).join(''), r.adresse_nom_voie]
    .filter(Boolean).join(' ');
  const town = [r.code_postal, r.nom_commune].filter(Boolean).join(' ');
  return [street, town].filter(Boolean).join(', ');
}

function pushUnique<T>(list: T[], item: T) {
  const key = JSON.stringify(item);
  if (!list.some((x) => JSON.stringify(x) === key)) list.push(item);
}

/** Groups DVF rows by sale, newest first. A sale spans several rows (one per lot and parcel). */
export function groupSales(rows: Sale[]): Mutation[] {
  const byId = new Map<string, Mutation>();
  for (const r of rows) {
    let m = byId.get(r.id_mutation);
    if (!m) {
      m = {
        id: r.id_mutation, date: r.date_mutation, nature: r.nature_mutation,
        price: r.valeur_fonciere ?? null, address: addressOf(r), parcels: [], lots: [], land: [],
      };
      byId.set(r.id_mutation, m);
    }
    if (!m.parcels.includes(r.id_parcelle)) m.parcels.push(r.id_parcelle);
    if (r.type_local) {
      pushUnique(m.lots, { type: r.type_local, surface: r.surface_reelle_bati ?? null, rooms: r.nombre_pieces_principales ?? null });
    }
    if (r.nature_culture && r.surface_terrain != null) {
      pushUnique(m.land, { nature: r.nature_culture, surface: r.surface_terrain });
    }
  }
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function forParcel(ms: Mutation[], parcel: string): Mutation[] {
  return ms.filter((m) => m.parcels.includes(parcel));
}

/** Other parcels sold in the same transactions as this parcel. */
export function otherParcels(sales: Mutation[], parcel: string): string[] {
  return [...new Set(sales.flatMap((m) => m.parcels))].filter((id) => id !== parcel);
}

/**
 * How a sale relates to a property: the sale's parcels outside the selected one when it covers
 * several, and — when it does not include the selected parcel — the property parcels it concerns.
 */
export function saleScope(parcels: string[], main: string, property: string[]): { others: string[]; via: string[] } {
  const via = parcels.includes(main) ? [] : parcels.filter((id) => property.includes(id));
  return { others: parcels.length > 1 ? parcels.filter((id) => id !== main && !via.includes(id)) : [], via };
}

export function matchesFiltre(m: Mutation, f: Filtre): boolean {
  switch (f) {
    case 'tous': return true;
    case 'maison': return m.lots.some((l) => l.type === 'Maison');
    case 'appartement': return m.lots.some((l) => l.type === 'Appartement');
    case 'local': return m.lots.some((l) => l.type.startsWith('Local'));
  }
}

export interface LinkTarget { commune: string; communeName: string; lat: number; lng: number; bnbId: string | null }

/** Public services about the same place, as linked by the original site. */
export function linkCards(t: LinkTarget): { label: string; href: string }[] {
  const name = encodeURIComponent(t.communeName);
  const zoom = 17;
  return [
    { label: 'Connexion internet (ARCEP)',
      href: `https://maconnexioninternet.arcep.fr/?lat=${t.lat}&lng=${t.lng}&zoom=${zoom}&mode=normal` },
    { label: 'Risques (Géorisques)',
      href: 'https://www.georisques.gouv.fr/mes-risques/connaitre-les-risques-pres-de-chez-moi/rapport2'
        + `?form-adresse=true&isCadastre=false&city=${name}&type=housenumber&typeForm=commune&codeInsee=${t.commune}&lon=${t.lng}&lat=${t.lat}` },
    { label: "Urbanisme (Géoportail de l'urbanisme)",
      href: `https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&zoom=${zoom}&lon=${t.lng}&lat=${t.lat}` },
    { label: 'Rénovation énergétique (Go Rénove)',
      href: t.bnbId ? `https://particulier.gorenove.fr/map?bnb_id=${encodeURIComponent(t.bnbId)}` : 'https://particulier.gorenove.fr/' },
    { label: 'Accessibilité (Acceslibre)',
      href: `https://acceslibre.beta.gouv.fr/recherche/?what=&where=${name}&lat=${t.lat}&lon=${t.lng}&code=${t.commune}&search_type=municipality` },
    { label: 'Registre des copropriétés', href: 'https://www.registre-coproprietes.gouv.fr/annuaire' },
  ];
}
