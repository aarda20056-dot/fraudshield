import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Router } from 'express';
import request from 'supertest';
import { z } from 'zod';
import { AppError } from '../src/middleware/errorHandler.js';
import { buildApp, createMemoryLogger, UUID_PATTERN } from './helpers.js';

const failing = {
  name: 'failing',
  createRouter: () =>
    Router()
      .get('/fail/app-error', () => {
        throw new AppError(409, 'COMPLAINT_ALREADY_EXISTS', 'Bu mesaj için ihbar var.', {
          complaintId: '6650a0000000000000000123',
          status: 'received',
        });
      })
      .get('/fail/app-error-no-details', () => {
        throw new AppError(404, 'NOT_FOUND', 'Kayıt bulunamadı.');
      })
      .get('/fail/zod', () => {
        z.strictObject({ weeks: z.number().min(1) }).parse({ weeks: 0, extra: true });
      })
      .get('/fail/unexpected', () => {
        const err = new Error('connect ECONNREFUSED mongodb://gateway_rw:hunter2@mongo:27017');
        err.query = { email: 'ayse.demo@example.com' };
        throw err;
      })
      .get('/fail/async', async () => {
        await Promise.resolve();
        throw new TypeError('Cannot read properties of undefined');
      })
      .get('/fail/non-error', () => {
        throw 'a plain string';
      })
      // What an HTTP client throws when a downstream service answers 4xx.
      .get('/fail/upstream/:status', (req) => {
        const err = new Error(`link-check answered ${req.params.status} at http://link-check:8081/internal`);
        err.status = Number(req.params.status);
        err.statusCode = err.status;
        throw err;
      })
      .get('/fail/typed', () => {
        const err = new Error('not a body-parser error');
        err.status = 400;
        err.type = 'upstream.rejected';
        throw err;
      })
      .get('/fail/params/:id', (req, res) => res.json(req.params))
      .post('/fail/echo', (req, res) => res.json(req.body)),
};

const app = () => buildApp({ modules: [failing] });

function assertErrorShape(res) {
  assert.match(res.headers['content-type'], /^application\/json/);
  assert.deepEqual(Object.keys(res.body), ['code', 'message', 'details', 'requestId']);
  assert.match(res.body.code, /^[A-Z][A-Z0-9_]*$/);
  assert.equal(typeof res.body.message, 'string');
  assert.ok(res.body.details === null || typeof res.body.details === 'object');
  assert.match(res.body.requestId, UUID_PATTERN);
  assert.equal(res.body.requestId, res.headers['x-request-id']);
}

test('AppError keeps status, code, message and details', () => {
  const err = new AppError(403, 'FORBIDDEN', 'Bu işlem için yetkiniz yok.', { permission: 'stats:read' });
  assert.ok(err instanceof Error);
  assert.equal(err.status, 403);
  assert.equal(err.code, 'FORBIDDEN');
  assert.equal(err.message, 'Bu işlem için yetkiniz yok.');
  assert.deepEqual(err.details, { permission: 'stats:read' });
  assert.equal(new AppError(404, 'NOT_FOUND', 'x').details, null);
});

test('an AppError is returned with its status and the common body', async () => {
  const res = await request(app()).get('/api/v1/fail/app-error');
  assert.equal(res.status, 409);
  assertErrorShape(res);
  assert.equal(res.body.code, 'COMPLAINT_ALREADY_EXISTS');
  assert.equal(res.body.message, 'Bu mesaj için ihbar var.');
  assert.deepEqual(res.body.details, { complaintId: '6650a0000000000000000123', status: 'received' });

  const bare = await request(app()).get('/api/v1/fail/app-error-no-details');
  assert.equal(bare.status, 404);
  assertErrorShape(bare);
  assert.equal(bare.body.details, null);
});

test('an unknown path is 404 NOT_FOUND, inside and outside /api/v1', async () => {
  for (const [method, path] of [
    ['get', '/api/v1/unknown'],
    ['post', '/api/v1/fail/zod'],
    ['get', '/unknown'],
    ['get', '/api/v2/users/me'],
  ]) {
    const res = await request(app())[method](path);
    assert.equal(res.status, 404, path);
    assertErrorShape(res);
    assert.equal(res.body.code, 'NOT_FOUND');
    assert.equal(res.body.details, null);
  }
});

test('a ZodError is 400 VALIDATION_ERROR with field details', async () => {
  const res = await request(app()).get('/api/v1/fail/zod');
  assert.equal(res.status, 400);
  assertErrorShape(res);
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  const paths = res.body.details.issues.map((issue) => issue.path).sort();
  assert.deepEqual(paths, ['extra', 'weeks']);
  for (const issue of res.body.details.issues) {
    assert.deepEqual(Object.keys(issue), ['path', 'message']);
    assert.ok(issue.message.length > 0);
  }
});

test('a malformed JSON body is 400 VALIDATION_ERROR', async () => {
  const res = await request(app())
    .post('/api/v1/fail/echo')
    .set('Content-Type', 'application/json')
    .send('{"email": ');
  assert.equal(res.status, 400);
  assertErrorShape(res);
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(res.body.details.issues));
  assert.ok(!JSON.stringify(res.body).includes('Unexpected'), 'parser internals are not echoed');
});

test('an oversized body and an undecodable path parameter are client errors, not 500', async () => {
  const big = await request(app())
    .post('/api/v1/fail/echo')
    .send({ text: 'x'.repeat(200 * 1024) });
  assert.equal(big.status, 400);
  assertErrorShape(big);
  assert.equal(big.body.code, 'VALIDATION_ERROR');

  const undecodable = await request(app()).get('/api/v1/fail/params/%E0%A4%A');
  assert.equal(undecodable.status, 400);
  assertErrorShape(undecodable);
  assert.equal(undecodable.body.code, 'VALIDATION_ERROR');
  assert.ok(!undecodable.text.includes('%E0'), 'the raw value is not echoed');

  const unmatched = await request(app()).get('/api/v1/nothing/%E0%A4%A');
  assert.equal(unmatched.status, 404);
  assertErrorShape(unmatched);
});

test('a body in an unsupported charset or encoding is 400 VALIDATION_ERROR', async () => {
  const charset = await request(app())
    .post('/api/v1/fail/echo')
    .set('Content-Type', 'application/json; charset=iso-8859-1')
    .send('{"a":1}');
  assert.equal(charset.status, 400);
  assertErrorShape(charset);
  assert.equal(charset.body.code, 'VALIDATION_ERROR');

  const encoding = await request(app())
    .post('/api/v1/fail/echo')
    .set('Content-Type', 'application/json')
    .set('Content-Encoding', 'compress')
    .send('{"a":1}');
  assert.equal(encoding.status, 400);
  assertErrorShape(encoding);
  assert.equal(encoding.body.code, 'VALIDATION_ERROR');
});

test('a status carried by a foreign error is not trusted: it is a logged 500, not the caller\'s 400', async () => {
  const { logger, lines } = createMemoryLogger();
  const instance = buildApp({ modules: [failing], logger });

  const paths = ['/api/v1/fail/upstream/404', '/api/v1/fail/upstream/401', '/api/v1/fail/upstream/429', '/api/v1/fail/typed'];
  for (const path of paths) {
    const res = await request(instance).get(path);
    assert.equal(res.status, 500, path);
    assertErrorShape(res);
    assert.equal(res.body.code, 'INTERNAL_ERROR');
    assert.equal(res.body.details, null);
    assert.ok(!res.text.includes('link-check'), 'the upstream address is not echoed');
    assert.equal(res.headers['www-authenticate'], undefined);
  }

  const logged = lines.filter((line) => line.msg === 'request failed');
  assert.equal(logged.length, paths.length, 'every upstream failure reaches the log');
  assert.match(logged[0].err.message, /link-check answered 404/);
  assert.equal(logged[0].requestId.length, 36);
});

test('an unexpected error is a generic 500 that leaks nothing', async () => {
  const { logger, lines } = createMemoryLogger();
  const instance = buildApp({ modules: [failing], logger });

  for (const path of ['/api/v1/fail/unexpected', '/api/v1/fail/async', '/api/v1/fail/non-error']) {
    const res = await request(instance).get(path);
    assert.equal(res.status, 500, path);
    assertErrorShape(res);
    assert.equal(res.body.code, 'INTERNAL_ERROR');
    assert.equal(res.body.details, null);
    for (const secret of ['hunter2', 'mongodb://', 'ECONNREFUSED', 'ayse.demo', 'undefined', 'plain string', 'stack', '.js']) {
      assert.ok(!res.text.includes(secret), `${path} leaks "${secret}"`);
    }
  }

  const logged = lines.filter((line) => line.msg === 'request failed');
  assert.equal(logged.length, 3, 'every unexpected error is logged once');
  assert.match(logged[0].err.message, /ECONNREFUSED/);
  assert.match(logged[0].err.stack, /Error/);
});

test('client errors are not logged as failures', async () => {
  const { logger, lines } = createMemoryLogger();
  const instance = buildApp({ modules: [failing], logger });
  await request(instance).get('/api/v1/fail/zod');
  await request(instance).get('/api/v1/unknown');
  assert.equal(lines.filter((line) => line.msg === 'request failed').length, 0);
});
