export type Level = 'fra' | 'departement' | 'commune' | 'section' | 'parcelle';
export type Filtre = 'tous' | 'maison' | 'appartement' | 'local';

export const LEVELS: Level[] = ['fra', 'departement', 'commune', 'section', 'parcelle'];
export const FILTRES: Filtre[] = ['tous', 'maison', 'appartement', 'local'];

/** Départements absent from DVF (Alsace-Moselle land registry, Mayotte). */
export const NO_DATA_DEPS = ['57', '67', '68', '976'];

export const MEDIAN_FIELD = { tous: 'm_am', maison: 'm_m', appartement: 'm_a', local: 'm_l' } as const;
export const COUNT_FIELD = { tous: 'am', maison: 'm', appartement: 'a', local: 'l' } as const;
export const DISTRIBUTION_KEY = {
  tous: 'apt_maison', maison: 'maison', appartement: 'appartement', local: 'local',
} as const;

const DEP = /^(\d{2,3}|2[AB])$/;
const COMMUNE = /^(\d{5}|2[AB]\d{3})$/;
const ALNUM = /^[0-9A-Za-z]+$/;

export function depOfCommune(insee: string): string {
  return insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2);
}

export function levelOfCode(code: string): Level | null {
  if (code === '') return 'fra';
  if (DEP.test(code)) return 'departement';
  if (COMMUNE.test(code)) return 'commune';
  if ((code.length === 10 || code.length === 14) && COMMUNE.test(code.slice(0, 5)) && ALNUM.test(code)) {
    return code.length === 10 ? 'section' : 'parcelle';
  }
  return null;
}

export interface Ancestors { dep?: string; commune?: string; section?: string; parcelle?: string }

export function ancestors(level: Level, code: string): Ancestors {
  const depth = LEVELS.indexOf(level);
  const out: Ancestors = {};
  if (depth >= 1) out.dep = depth === 1 ? code : depOfCommune(code);
  if (depth >= 2) out.commune = code.slice(0, 5);
  if (depth >= 3) out.section = code.slice(0, 10);
  if (depth >= 4) out.parcelle = code;
  return out;
}

export function sectionPath(sectionOrParcel: string): { insee: string; section5: string } {
  return { insee: sectionOrParcel.slice(0, 5), section5: sectionOrParcel.slice(5, 10) };
}

/** Query key of the raw sales table for a selection; null for the whole country. */
export function tableKey(level: Level, code: string): { key: 'dep' | 'com' | 'section' | 'parcelle'; code: string } | null {
  switch (level) {
    case 'fra': return null;
    case 'departement': return { key: 'dep', code };
    case 'commune': return { key: 'com', code };
    case 'section': return { key: 'section', code };
    case 'parcelle': return { key: 'parcelle', code };
  }
}
