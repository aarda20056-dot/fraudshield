import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Router } from 'express';
import request from 'supertest';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { seedStore } from './fixtures.js';
import { loggablePath } from '../src/middleware/requestId.js';
import { bearer, buildApp, createMemoryLogger, UUID_PATTERN } from './helpers.js';

const probe = {
  name: 'probe',
  createRouter: () =>
    Router()
      .get('/probe/ok', (req, res) => {
        req.log.info('inside the handler');
        res.json({ requestId: req.id });
      })
      .get('/probe/boom', () => {
        throw new Error('database password is hunter2');
      }),
};

test('X-Request-Id is a fresh UUID on a successful response', async () => {
  const store = createMemoryStore();
  await seedStore(store);
  const app = buildApp({ store });
  const first = await request(app).get('/api/v1/users/me').set(bearer('user'));
  const second = await request(app).get('/api/v1/users/me').set(bearer('user'));
  assert.equal(first.status, 200);
  assert.match(first.headers['x-request-id'], UUID_PATTERN);
  assert.match(second.headers['x-request-id'], UUID_PATTERN);
  assert.notEqual(first.headers['x-request-id'], second.headers['x-request-id']);
});

test('X-Request-Id is present on /health, on 404 and on error responses', async () => {
  const app = buildApp({ modules: [probe] });
  const health = await request(app).get('/health');
  assert.match(health.headers['x-request-id'], UUID_PATTERN);

  for (const [path, status] of [
    ['/api/v1/does-not-exist', 404],
    ['/outside-the-api', 404],
    ['/api/v1/probe/boom', 500],
  ]) {
    const res = await request(app).get(path);
    assert.equal(res.status, status, path);
    assert.match(res.headers['x-request-id'], UUID_PATTERN, path);
    assert.equal(res.body.requestId, res.headers['x-request-id'], path);
  }

  const unauthorized = await request(buildApp()).get('/api/v1/users/me');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.body.requestId, unauthorized.headers['x-request-id']);
});

test('a request id sent by the client is not trusted', async () => {
  const res = await request(buildApp()).get('/health').set('X-Request-Id', 'client-chosen');
  assert.match(res.headers['x-request-id'], UUID_PATTERN);
});

test('req.id equals the header and every log line of the request carries requestId', async () => {
  const { logger, lines } = createMemoryLogger();
  const app = buildApp({ modules: [probe], logger });

  const res = await request(app).get('/api/v1/probe/ok?secret=1').set('Authorization', 'Bearer abc');
  assert.equal(res.body.requestId, res.headers['x-request-id']);

  await request(app).get('/api/v1/probe/boom');

  const ofFirst = lines.filter((line) => line.requestId === res.headers['x-request-id']);
  assert.ok(ofFirst.some((line) => line.msg === 'inside the handler'));
  assert.ok(ofFirst.some((line) => line.res?.statusCode === 200), 'access log line');
  assert.ok(lines.length >= 4);
  for (const line of lines) assert.match(line.requestId, UUID_PATTERN, JSON.stringify(line));

  const errorLine = lines.find((line) => line.msg === 'request failed');
  assert.ok(errorLine, 'the unexpected error is logged');
  assert.match(errorLine.err.message, /hunter2/);

  const text = JSON.stringify(lines.filter((line) => line.msg !== 'request failed'));
  assert.ok(!text.includes('Bearer abc'), 'the Authorization header is not logged');
  assert.ok(!text.includes('secret=1'), 'the query string is not logged');
});

test('the family invite token in the path is masked in the access log', async () => {
  const { logger, lines } = createMemoryLogger();
  const app = buildApp({ logger });
  const token = 'c'.repeat(64);

  const res = await request(app).post(`/api/v1/family-invites/${token}/accept`).set(bearer('user'));
  assert.equal(res.status, 404);
  assert.ok(lines.some((line) => line.req?.url === '/api/v1/family-invites/***/accept'), 'access log line');
  assert.ok(!JSON.stringify(lines).includes(token), 'the token is not logged');
  assert.equal(loggablePath('/api/v1/family-groups/mine?x=1'), '/api/v1/family-groups/mine');
});
