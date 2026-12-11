import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createLinkCheckClient } from '../src/clients/linkCheckClient.js';

// A stand-in for the link-check service whose behaviour each test chooses.
let behaviour = () => ({ status: 200, body: { results: [] } });
let lastRequest = null;
const server = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  lastRequest = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null };
  const { status = 200, body, delayMs = 0 } = behaviour(lastRequest);
  setTimeout(() => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  }, delayMs);
});

let baseUrl;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// Mirrors the mock mode of services/link-check: listed hosts are malicious.
const mockLinkCheck = ({ body }) => ({
  body: {
    results: body.urls.map((url) => ({
      url,
      verdict: url.includes('guvenli-giris.example') ? 'malicious' : 'clean',
      source: 'safe_browsing',
    })),
  },
});

const unknown = (url) => ({ url, verdict: 'unknown', source: null });

test('clean URL: the verdict of link-check is returned as it is', async () => {
  behaviour = mockLinkCheck;
  const client = createLinkCheckClient({ baseUrl });
  assert.deepEqual(await client.check(['https://www.example.com/']), [
    { url: 'https://www.example.com/', verdict: 'clean', source: 'safe_browsing' },
  ]);
  assert.equal(lastRequest.method, 'POST');
  assert.equal(lastRequest.url, '/internal/link-check');
  assert.deepEqual(lastRequest.body, { urls: ['https://www.example.com/'] });
});

test('malicious URL among others: order and verdicts are kept', async () => {
  behaviour = mockLinkCheck;
  const client = createLinkCheckClient({ baseUrl });
  const urls = ['http://guvenli-giris.example/dogrula', 'https://www.example.com/'];
  assert.deepEqual(
    (await client.check(urls)).map((r) => [r.url, r.verdict]),
    [[urls[0], 'malicious'], [urls[1], 'clean']],
  );
});

test('unreachable service: every URL is unknown with a null source, nothing is thrown', async () => {
  const closed = createServer();
  closed.listen(0, '127.0.0.1');
  await once(closed, 'listening');
  const { port } = closed.address();
  await new Promise((resolve) => closed.close(resolve));

  const client = createLinkCheckClient({ baseUrl: `http://127.0.0.1:${port}` });
  const urls = ['http://guvenli-giris.example/dogrula', 'https://www.example.com/'];
  assert.deepEqual(await client.check(urls), urls.map(unknown));
});

test('a service slower than the deadline counts as unreachable', async () => {
  behaviour = (req) => ({ ...mockLinkCheck(req), delayMs: 300 });
  const client = createLinkCheckClient({ baseUrl, timeoutMs: 50 });
  const started = Date.now();
  assert.deepEqual(await client.check(['https://www.example.com/']), [unknown('https://www.example.com/')]);
  assert.ok(Date.now() - started < 250, 'the client did not wait for the slow answer');
});

test('the default deadline is 3 seconds', async () => {
  const { LINK_CHECK_TIMEOUT_MS } = await import('../src/clients/linkCheckClient.js');
  assert.equal(LINK_CHECK_TIMEOUT_MS, 3000);
});

test('an error status or a body of the wrong shape gives unknown verdicts', async () => {
  const client = createLinkCheckClient({ baseUrl });
  const urls = ['https://www.example.com/'];
  for (const answer of [
    { status: 500, body: { code: 'INTERNAL_ERROR' } },
    { status: 400, body: { code: 'VALIDATION_ERROR' } },
    { body: 'not json' },
    { body: { results: [] } },
    { body: { results: [{ url: 'https://other.example/', verdict: 'clean', source: 'safe_browsing' }] } },
    { body: { results: [{ url: urls[0], verdict: 'harmless', source: 'safe_browsing' }] } },
    { body: { results: [{ url: urls[0], verdict: 'clean', source: null }] } },
  ]) {
    behaviour = () => answer;
    assert.deepEqual(await client.check(urls), urls.map(unknown), JSON.stringify(answer));
  }
});

test('the request id is forwarded in X-Request-Id', async () => {
  behaviour = mockLinkCheck;
  const client = createLinkCheckClient({ baseUrl });
  const requestId = '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d';
  await client.check(['https://www.example.com/'], { requestId });
  assert.equal(lastRequest.headers['x-request-id'], requestId);
});

test('no URLs: no request is made', async () => {
  lastRequest = null;
  const client = createLinkCheckClient({ baseUrl });
  assert.deepEqual(await client.check([]), []);
  assert.equal(lastRequest, null);
});

test('failures are logged at warn without the URLs themselves', async () => {
  const lines = [];
  const logger = { warn: (fields, msg) => lines.push({ fields, msg }) };
  behaviour = () => ({ status: 503, body: {} });
  await createLinkCheckClient({ baseUrl, logger }).check(['http://secret.example/?token=abc']);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].fields.status, 503);
  assert.ok(!JSON.stringify(lines[0]).includes('secret.example'));
});
