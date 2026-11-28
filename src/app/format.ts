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
