import type { EstimatorFields } from '../url';
import type { Kind, LandNature } from './comparables';

/** What the user said about the property to estimate, once complete. */
export interface Inputs {
  kind: Kind;
  /** Living area; for land, the land area. */
  surface: number;
  land: number | null;
  nature: LandNature | null;
  rooms: number | null;
  dpe: string | null;
}

export type FieldErrors = Partial<Record<'surf' | 'terrain' | 'nature', string>>;

/** Checks that the required fields for the chosen kind are there. */
export function validInputs(s: EstimatorFields): { inputs: Inputs | null; errors: FieldErrors } {
  if (!s.est) return { inputs: null, errors: {} };
  const errors: FieldErrors = {};
  if (s.est === 'terrain') {
    if (s.terrain === null) errors.terrain = 'Indiquez une surface';
    if (s.nature === null) errors.nature = 'Indiquez la nature du terrain';
    if (s.terrain === null || s.nature === null) return { inputs: null, errors };
    return { inputs: { kind: 'terrain', surface: s.terrain, land: s.terrain, nature: s.nature, rooms: null, dpe: null }, errors };
  }
  if (s.surf === null) return { inputs: null, errors: { surf: 'Indiquez une surface' } };
  return {
    inputs: { kind: s.est, surface: s.surf, land: s.est === 'maison' ? s.terrain : null, nature: null, rooms: s.pieces, dpe: s.dpe },
    errors,
  };
}

/**
 * What a typed number means: '12,5' or '12.5' → 12.5. An empty field is no value; anything
 * that is not a number in ]0, max] (a whole one when `whole`) is invalid.
 */
export function parseNumber(text: string, max: number, whole = false): { value: number | null; invalid: boolean } {
  const trimmed = text.trim();
  if (trimmed === '') return { value: null, invalid: false };
  const n = Number(trimmed.replace(',', '.'));
  const ok = Number.isFinite(n) && n > 0 && n <= max && (!whole || Number.isInteger(n));
  return ok ? { value: n, invalid: false } : { value: null, invalid: true };
}
