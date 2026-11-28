export type PagingStatus = 'idle' | 'loading' | 'done' | 'error';

/** State of the sales table after a page arrived: more to load, end of list, or a failure. */
export function afterBatch(batch: unknown[] | null, pageSize: number): PagingStatus {
  if (batch === null) return 'error';
  return batch.length < pageSize ? 'done' : 'idle';
}
