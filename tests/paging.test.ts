import { expect, test } from 'vitest';
import { afterBatch } from '../src/app/tableau/paging';

test('a full page means there may be more', () => {
  expect(afterBatch(new Array(20), 20)).toBe('idle');
});

test('a short or empty page is the end of the list', () => {
  expect(afterBatch(new Array(3), 20)).toBe('done');
  expect(afterBatch([], 20)).toBe('done');
});

test('a failed page is an error, never the end of the list', () => {
  expect(afterBatch(null, 20)).toBe('error');
});
