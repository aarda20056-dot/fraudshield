import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../src/lib/errors.js';
import { paginate, paginationQuerySchema, parsePagination } from '../src/lib/pagination.js';

const isValidationErrorOn = (field) => (err) => {
  assert.ok(err instanceof AppError);
  assert.equal(err.status, 400);
  assert.equal(err.code, 'VALIDATION_ERROR');
  assert.ok(err.details.issues.some((issue) => issue.path === field && issue.message.length > 0));
  return true;
};

test('parsePagination applies the contract defaults', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 20 });
  assert.deepEqual(parsePagination(undefined), { page: 1, limit: 20 });
});

test('parsePagination reads page and limit and ignores other keys', () => {
  assert.deepEqual(parsePagination({ page: '3', limit: '50', label: 'fraud' }), { page: 3, limit: 50 });
  assert.deepEqual(parsePagination({ limit: '1' }), { page: 1, limit: 1 });
  assert.deepEqual(parsePagination({ limit: '100' }), { page: 1, limit: 100 });
});

test('parsePagination rejects values outside the contract', () => {
  for (const page of ['0', '-1', '1.5', 'abc', '', ' 2', '1e3', '0x10', ['1', '2']]) {
    assert.throws(() => parsePagination({ page }), isValidationErrorOn('page'), `page=${page}`);
  }
  for (const limit of ['0', '101', '-5', '2.0', 'ten', '', ['5']]) {
    assert.throws(() => parsePagination({ limit }), isValidationErrorOn('limit'), `limit=${limit}`);
  }
});

test('paginationQuerySchema can be extended with filters', () => {
  const schema = paginationQuerySchema.extend({});
  assert.deepEqual(schema.parse({ page: '2' }), { page: 2, limit: 20 });
});

test('paginate returns the list envelope', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(paginate(items, { page: 1, limit: 2 }), { items: ['a', 'b'], page: 1, limit: 2, total: 5 });
  assert.deepEqual(paginate(items, { page: 3, limit: 2 }), { items: ['e'], page: 3, limit: 2, total: 5 });
  assert.deepEqual(paginate(items, { page: 1, limit: 20 }), { items, page: 1, limit: 20, total: 5 });
});

test('paginate returns an empty page past the end and for an empty list', () => {
  assert.deepEqual(paginate(['a'], { page: 9, limit: 20 }), { items: [], page: 9, limit: 20, total: 1 });
  assert.deepEqual(paginate([], { page: 1, limit: 20 }), { items: [], page: 1, limit: 20, total: 0 });
});

test('paginate reports a given total when the list is only the start of a longer result', () => {
  // A contract example: one item on the page, eight records in all.
  assert.deepEqual(paginate(['a'], { page: 1, limit: 20, total: 8 }), { items: ['a'], page: 1, limit: 20, total: 8 });
  assert.deepEqual(paginate(['a'], { page: 2, limit: 1, total: 8 }), { items: [], page: 2, limit: 1, total: 8 });
  assert.deepEqual(paginate(['a', 'b'], { total: 2 }), { items: ['a', 'b'], page: 1, limit: 20, total: 2 });
  assert.equal(paginate([], { total: 0 }).total, 0);
});

test('paginate rejects a total that contradicts the list', () => {
  for (const total of [1, -1, 2.5, '8', null, Number.NaN]) {
    assert.throws(() => paginate(['a', 'b'], { page: 1, limit: 20, total }), RangeError, String(total));
  }
});

test('paginate defaults to the first page of 20 and does not change its input', () => {
  const items = Array.from({ length: 25 }, (unused, index) => index);
  const result = paginate(items);
  assert.equal(result.items.length, 20);
  assert.equal(result.total, 25);
  assert.equal(items.length, 25);
});
