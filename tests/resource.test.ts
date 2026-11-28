import { expect, test } from 'vitest';
import type { Resource } from 'solid-js';
import { current } from '../src/app/resource';

const resource = (value: string, loading: boolean) => Object.assign(() => value, { loading }) as unknown as Resource<string>;

test('current hides the previous value while the resource reloads', () => {
  expect(current(resource('previous parcel', true))).toBeUndefined();
});

test('current gives the value once loaded', () => {
  expect(current(resource('this parcel', false))).toBe('this parcel');
});
