import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Router } from 'express';
import request from 'supertest';
import { z } from 'zod';
import { buildApp } from './helpers.js';

const things = {
  name: 'things',
  createRouter: ({ validate }) =>
    Router()
      .post(
        '/things',
        validate({ body: z.strictObject({ name: z.string().min(2), count: z.number().int().default(1) }) }),
        (req, res) => res.json({ body: req.body, validated: req.validated }),
      )
      .get(
        '/things/:id',
        validate({
          params: z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) }),
          query: z.object({ weeks: z.coerce.number().int().min(1).max(26).default(8) }),
        }),
        (req, res) => res.json(req.validated),
      ),
};
const app = buildApp({ modules: [things] });

function assertValidationError(res, paths) {
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.equal(res.body.message, 'İstek doğrulanamadı.');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
  for (const issue of res.body.details.issues) assert.equal(typeof issue.message, 'string');
}

test('a valid body is parsed, defaults applied, and exposed on req.body and req.validated', async () => {
  const res = await request(app).post('/api/v1/things').send({ name: 'abc' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.body, { name: 'abc', count: 1 });
  assert.deepEqual(res.body.validated.body, { name: 'abc', count: 1 });
});

test('body problems are reported per field', async () => {
  const res = await request(app).post('/api/v1/things').send({ name: 'a', count: 1.5 });
  assertValidationError(res, ['count', 'name']);
});

test('unknown body fields are rejected by a strict schema, one issue per field', async () => {
  const res = await request(app).post('/api/v1/things').send({ name: 'abc', role: 'admin', isAdmin: true });
  assertValidationError(res, ['isAdmin', 'role']);
});

test('a missing body or a non-JSON body is a validation error', async () => {
  assertValidationError(await request(app).post('/api/v1/things'), ['name']);
  const text = await request(app).post('/api/v1/things').set('Content-Type', 'text/plain').send('name=abc');
  assertValidationError(text, ['name']);
  const array = await request(app).post('/api/v1/things').send([1, 2]);
  assert.equal(array.status, 400);
  assert.equal(array.body.code, 'VALIDATION_ERROR');
});

test('params and query are validated and transformed', async () => {
  const ok = await request(app).get('/api/v1/things/6650a0000000000000000051?weeks=4');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { params: { id: '6650a0000000000000000051' }, query: { weeks: 4 } });

  const defaults = await request(app).get('/api/v1/things/6650a0000000000000000051');
  assert.deepEqual(defaults.body.query, { weeks: 8 });

  assertValidationError(await request(app).get('/api/v1/things/not-an-id'), ['id']);
  assertValidationError(await request(app).get('/api/v1/things/6650a0000000000000000051?weeks=99'), ['weeks']);
});
