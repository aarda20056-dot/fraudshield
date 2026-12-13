import assert from 'node:assert/strict';
import { test } from 'node:test';
import pino from 'pino';
import request from 'supertest';
import { createApp, MAX_URL_LENGTH, MAX_URLS } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const app = createApp({ config: loadConfig({ NODE_ENV: 'test' }), logger: pino({ level: 'silent' }) });
const check = (body) => request(app).post('/internal/link-check').send(body);

function assertErrorBody(res, status, code) {
  assert.equal(res.status, status);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.equal(res.body.requestId, res.headers['x-request-id']);
}

test('GET /health reports the Safe Browsing mode', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok', safeBrowsingMode: 'mock', mongo: null });
});

test('mock mode: a listed host is malicious, any other URL is clean', async () => {
  const res = await check({ urls: ['http://guvenli-giris.example/dogrula', 'https://www.example.com/kampanya'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    results: [
      { url: 'http://guvenli-giris.example/dogrula', verdict: 'malicious', source: 'safe_browsing' },
      { url: 'https://www.example.com/kampanya', verdict: 'clean', source: 'safe_browsing' },
    ],
  });
});

test('results keep the order and the exact URLs of the request', async () => {
  const urls = ['b.example', 'HTTPS://TestSafeBrowsing.AppSpot.com/s/phishing.html', 'a.example'];
  const res = await check({ urls });
  assert.deepEqual(res.body.results.map((r) => r.url), urls);
  assert.deepEqual(res.body.results.map((r) => r.verdict), ['clean', 'malicious', 'clean']);
});

test('subdomains of a listed host are malicious; look-alike hosts are not', async () => {
  const res = await check({
    urls: ['http://giris.guvenli-giris.example/', 'http://guvenli-giris.example.evil.test/', 'http://notguvenli-giris.example/'],
  });
  assert.deepEqual(res.body.results.map((r) => r.verdict), ['malicious', 'clean', 'clean']);
});

test('an address without a scheme is read as http; an unparsable one is unknown', async () => {
  const res = await check({ urls: ['guvenli-giris.example/dogrula', 'http://[not-a-host'] });
  assert.deepEqual(res.body.results.map((r) => r.verdict), ['malicious', 'unknown']);
});

test('the body is validated', async () => {
  for (const body of [
    {},
    { urls: [] },
    { urls: 'http://a.example' },
    { urls: [''] },
    { urls: ['x'.repeat(MAX_URL_LENGTH + 1)] },
    { urls: Array.from({ length: MAX_URLS + 1 }, (_, i) => `http://h${i}.example`) },
    { urls: ['http://a.example'], extra: true },
  ]) {
    assertErrorBody(await check(body), 400, 'VALIDATION_ERROR');
  }
  assert.equal((await check({ urls: Array.from({ length: MAX_URLS }, (_, i) => `http://h${i}.example`) })).status, 200);
});

test('malformed JSON is a 400 with the error body', async () => {
  const res = await request(app)
    .post('/internal/link-check')
    .set('Content-Type', 'application/json')
    .send('{"urls": [');
  assertErrorBody(res, 400, 'VALIDATION_ERROR');
});

test('the request id sent by the gateway is kept; a malformed one is replaced', async () => {
  const id = '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d';
  const kept = await request(app).get('/health').set('X-Request-Id', id);
  assert.equal(kept.headers['x-request-id'], id);

  const replaced = await request(app).get('/health').set('X-Request-Id', '<script>alert(1)</script>');
  assert.match(replaced.headers['x-request-id'], /^[0-9a-f-]{36}$/);
});

test('an unknown path is a 404 with the error body', async () => {
  assertErrorBody(await request(app).get('/internal/nope'), 404, 'NOT_FOUND');
  assertErrorBody(await request(app).get('/internal/link-check'), 404, 'NOT_FOUND');
});
