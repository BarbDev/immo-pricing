import type { Resource } from 'solid-js';

/** A resource keeps its previous value while it reloads: never show that under the new selection. */
export const current = <T,>(r: Resource<T>): T | undefined => (r.loading ? undefined : r());
