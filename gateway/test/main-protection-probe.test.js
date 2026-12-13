import assert from 'node:assert/strict';
import { test } from 'node:test';

test('K2-04 branch protection probe deliberately fails', () => {
  assert.fail('Intentional failure to verify that the required Gateway check blocks a merge.');
});
