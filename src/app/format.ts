const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const missing = (v: number | null | undefined): v is null | undefined => v == null || Number.isNaN(v);

export function entier(v: number | null | undefined): string {
  return missing(v) ? '—' : nf.format(v);
}

export function euros(v: number | null | undefined): string {
  return missing(v) ? '—' : `${nf.format(v)} €`;
}

export function eurosM2(v: number | null | undefined): string {
  return missing(v) ? '—' : `${nf.format(v)} €/m²`;
}

/** '2026-03-27' -> '27/03/2026' */
export function dateFr(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** '2021-07' -> 'juil. 2021' */
export function moisFr(ym: string): string {
  const [y, m] = ym.split('-');
  return `${MOIS[Number(m) - 1]} ${y}`;
}

const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Price per m² with cents below 10 €/m² (farmland sells for a few cents per m²). */
export function eurosM2Fine(v: number | null | undefined): string {
  if (missing(v)) return '—';
  return v < 10 ? `${nf2.format(v)}\u00a0€/m²` : eurosM2(v);
}
