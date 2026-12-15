// Application wiring: /health, Swagger UI, CORS, security headers and the
// module registry.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { Router } from 'express';
import request from 'supertest';
import { MODULE_NAMES, registeredModules } from '../src/modules/index.js';
import { createHealthHandler } from '../src/routes/health.js';
import { bearer, buildApp, buildConfig, loadContract } from './helpers.js';

const FRONTEND = 'http://localhost:5173';

test('GET /health maps the SOAP service HTTP status and connection failure', async () => {
  let status = 200;
  let receivedId;
  const soap = createServer((req, res) => {
    receivedId = req.headers['x-request-id'];
    res.writeHead(req.url === '/health' ? status : 404).end();
  });
  await new Promise((resolve) => soap.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + soap.address().port;
  const app = buildApp({ env: { COMPLAINT_SOAP_URL: url, LINK_CHECK_URL: url, NOTIFICATION_URL: url } });
  try {
    for (const [code, state, overall] of [[200, 'up', 'ok'], [503, 'down', 'degraded']]) {
      status = code;
      const res = await request(app).get('/health');
      assert.equal(res.body.services.complaintSoap, state);
      assert.equal(res.body.status, overall);
      assert.equal(receivedId, res.headers['x-request-id']);
    }
  } finally {
    await new Promise((resolve) => soap.close(resolve));
  }
  const offline = await request(app).get('/health');
  assert.equal(offline.body.services.complaintSoap, 'down');
  assert.equal(offline.body.status, 'degraded');
});

test('GET /health checks link-check and notification independently and reports the actual mode', async () => {
  let linkStatus = 200;
  let notificationStatus = 200;
  let mode = 'live';
  const requests = [];
  const link = createServer((req, res) => {
    requests.push({ service: 'link', id: req.headers['x-request-id'], path: req.url });
    res.writeHead(linkStatus, { 'Content-Type': 'application/json' }).end(JSON.stringify({ safeBrowsingMode: mode }));
  });
  const notification = createServer((req, res) => {
    requests.push({ service: 'notification', id: req.headers['x-request-id'], path: req.url });
    res.writeHead(notificationStatus).end();
  });
  await Promise.all([link, notification].map((server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))));
  const address = (server) => 'http://127.0.0.1:' + server.address().port;
  const app = buildApp({ env: { LINK_CHECK_URL: address(link), NOTIFICATION_URL: address(notification) } });
  try {
    let response = await request(app).get('/health');
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.services.linkCheck, 'up');
    assert.equal(response.body.services.notification, 'up');
    assert.equal(response.body.modes.safeBrowsingMode, 'live');
    assert.ok(requests.every((entry) => entry.id === response.headers['x-request-id'] && entry.path === '/health'));
    mode = 'mock';
    response = await request(app).get('/health');
    assert.equal(response.body.modes.safeBrowsingMode, 'mock');
    mode = 'unexpected';
    response = await request(app).get('/health');
    assert.equal(response.body.modes.safeBrowsingMode, null);
    linkStatus = 503;
    response = await request(app).get('/health');
    assert.equal(response.body.services.linkCheck, 'down');
    assert.equal(response.body.modes.safeBrowsingMode, null);
    assert.equal(response.body.status, 'degraded');
    linkStatus = 200;
    notificationStatus = 503;
    response = await request(app).get('/health');
    assert.equal(response.body.services.notification, 'down');
    assert.equal(response.body.services.linkCheck, 'up');
    assert.equal(response.body.status, 'degraded');
  } finally {
    await Promise.all([link, notification].map((server) => new Promise((resolve) => server.close(resolve))));
  }
  const offline = await request(app).get('/health');
  assert.equal(offline.body.services.linkCheck, 'down');
  assert.equal(offline.body.services.notification, 'down');
  assert.equal(offline.body.modes.safeBrowsingMode, null);
});

test('GET /health bounds slow HTTP service checks together', async () => {
  const server = createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  let body;
  const handler = createHealthHandler({
    config: { ...buildConfig(), linkCheckUrl: url, notificationUrl: url },
    mongoStatus: () => 'up',
    checkTimeoutMs: 100,
  });
  try {
    const start = Date.now();
    await handler({ id: 'slow-health' }, { json(value) { body = value; } });
    assert.ok(Date.now() - start < 1_000, 'slow services must not block health');
    assert.equal(body.services.linkCheck, 'down');
    assert.equal(body.services.notification, 'down');
    assert.equal(body.modes.safeBrowsingMode, null);
    assert.equal(body.status, 'degraded');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /health is public and has the Health shape', async () => {
  const res = await request(buildApp()).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    status: 'degraded',
    modes: { modelBackend: 'stub', safeBrowsingMode: null },
    modelVersion: null,
    services: { mongo: 'up', mlService: null, linkCheck: 'down', notification: 'down', complaintSoap: null },
  });
  const schema = loadContract().components.schemas.Health;
  assert.deepEqual(Object.keys(res.body).sort(), [...schema.required].sort());
  assert.deepEqual(Object.keys(res.body.services).sort(), [...schema.properties.services.required].sort());
});

test('GET /health reports MODEL_BACKEND and the mongo state', async () => {
  const real = await request(buildApp({ env: { MODEL_BACKEND: 'real' } })).get('/health');
  assert.equal(real.body.modes.modelBackend, 'real');

  const down = await request(buildApp({ mongoStatus: async () => 'down' })).get('/health');
  assert.equal(down.status, 200);
  assert.equal(down.body.status, 'degraded');
  assert.equal(down.body.services.mongo, 'down');

  const throwing = await request(
    buildApp({
      mongoStatus: () => {
        throw new Error('mongodb://user:pw@host unreachable');
      },
    }),
  ).get('/health');
  assert.equal(throwing.status, 200);
  assert.equal(throwing.body.services.mongo, 'down');
  assert.ok(!throwing.text.includes('unreachable'));

  const unchecked = await request(buildApp({ mongoStatus: () => null })).get('/health');
  assert.equal(unchecked.body.status, 'degraded');
  assert.equal(unchecked.body.services.mongo, null);

  const odd = await request(buildApp({ mongoStatus: () => 'connecting' })).get('/health');
  assert.equal(odd.body.services.mongo, null);
});

test('GET /health answers even when the mongo check never settles', async () => {
  const lines = [];
  const res = {
    json(body) {
      lines.push(body);
    },
  };
  const handler = createHealthHandler({
    config: buildConfig(),
    mongoStatus: () => new Promise(() => {}),
    checkTimeoutMs: 30,
  });
  const started = Date.now();
  await handler({}, res);
  assert.ok(Date.now() - started < 1_500);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].status, 'degraded');
  assert.equal(lines[0].services.mongo, 'down');
});

test('/health is only served at the root', async () => {
  const res = await request(buildApp()).get('/api/v1/health');
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});

test('Swagger UI is served at /api/v1/docs with the contract from contracts/', async () => {
  const app = buildApp();
  const redirect = await request(app).get('/api/v1/docs');
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, '/api/v1/docs/');

  const page = await request(app).get('/api/v1/docs/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /^text\/html/);
  assert.match(page.text, /swagger-ui/);

  const init = await request(app).get('/api/v1/docs/swagger-ui-init.js');
  assert.equal(init.status, 200);
  const contract = loadContract();
  assert.ok(init.text.includes(JSON.stringify(contract.info.title)));
  assert.ok(init.text.includes('/users/me/devices'));
  assert.ok(init.text.includes('getStatsSummary'));

  const bundle = await request(app).get('/api/v1/docs/swagger-ui-bundle.js');
  assert.equal(bundle.status, 200);
  const styles = await request(app).get('/api/v1/docs/swagger-ui.css');
  assert.equal(styles.status, 200);
});

test('under /api/v1/docs only the page and its assets are served; the rest is the JSON 404', async () => {
  const app = buildApp();
  const cases = [
    ['get', '/api/v1/docs/package.json'],
    ['get', '/api/v1/docs/nested/package.json'],
    ['get', '/api/v1/docs/no-such-file'],
    ['get', '/api/v1/docs/.env'],
    ['get', '/api/v1/docs/%00'],
    ['get', '/api/v1/docs/..%2f..%2fpackage.json'],
    ['post', '/api/v1/docs/'],
    ['post', '/api/v1/docs/x'],
    ['put', '/api/v1/docs/swagger-ui-init.js-not'],
    ['delete', '/api/v1/docs'],
  ];
  for (const [method, path] of cases) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 404, `${method} ${path}`);
    assert.match(res.headers['content-type'], /^application\/json/, `${method} ${path}`);
    assert.deepEqual(Object.keys(res.body), ['code', 'message', 'details', 'requestId'], `${method} ${path}`);
    assert.equal(res.body.code, 'NOT_FOUND');
    assert.equal(res.body.requestId, res.headers['x-request-id']);
  }
});

test('a malformed JSON body is 400 even without a token: the body is parsed before the routes', async () => {
  const app = buildApp();
  const malformed = await request(app)
    .post('/api/v1/messages/analyze')
    .set('Content-Type', 'application/json')
    .send('{bad');
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.code, 'VALIDATION_ERROR');

  // A well-formed body is never validated before authentication.
  const wellFormed = await request(app).post('/api/v1/messages/analyze').send({ unknown: true });
  assert.equal(wellFormed.status, 401);
  assert.equal(wellFormed.body.code, 'UNAUTHORIZED');
  const forbidden = await request(buildApp({ roles: { user: [] } }))
    .post('/api/v1/messages/analyze')
    .set(bearer('user'))
    .send({ unknown: true });
  assert.equal(forbidden.status, 403);
});

test('the contract path can be overridden and a wrong path fails at start-up', () => {
  assert.throws(
    () => buildApp({ config: buildConfig({ OPENAPI_PATH: './does/not/exist.yaml' }) }),
    /Cannot read the OpenAPI contract.*OPENAPI_PATH/,
  );
});

test('the content security policy is strict for the API and relaxed only for Swagger UI', async () => {
  const app = buildApp();
  const api = await request(app).get('/api/v1/users/me').set(bearer('user'));
  assert.equal(api.headers['content-security-policy'], "default-src 'none';frame-ancestors 'none'");
  const health = await request(app).get('/health');
  assert.equal(health.headers['content-security-policy'], "default-src 'none';frame-ancestors 'none'");
  const missing = await request(app).get('/api/v1/docsx');
  assert.equal(missing.headers['content-security-policy'], "default-src 'none';frame-ancestors 'none'");

  const docs = await request(app).get('/api/v1/docs/');
  const policy = docs.headers['content-security-policy'];
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.match(policy, /style-src 'self' 'unsafe-inline'/);
  assert.match(policy, /img-src 'self' data:/);
  assert.ok(!policy.includes('upgrade-insecure-requests'));
  assert.ok(!/script-src[^;]*unsafe/.test(policy), 'scripts stay same-origin only');
});

test('common security headers are set and Express is not advertised', async () => {
  const res = await request(buildApp()).get('/health');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.ok(res.headers['strict-transport-security']);
});

test('CORS allows only the configured origin, on /api/v1 and /health', async () => {
  const app = buildApp();
  for (const path of ['/health', '/api/v1/users/me']) {
    const allowed = await request(app).get(path).set('Origin', FRONTEND);
    assert.equal(allowed.headers['access-control-allow-origin'], FRONTEND, path);
    assert.match(allowed.headers['access-control-expose-headers'], /X-Request-Id/);

    const other = await request(app).get(path).set('Origin', 'https://evil.example');
    assert.notEqual(other.headers['access-control-allow-origin'], 'https://evil.example', path);
    assert.notEqual(other.headers['access-control-allow-origin'], '*', path);
  }
  assert.equal(
    (await request(app).get('/api/v1/users/me').set('Origin', FRONTEND)).headers['access-control-allow-credentials'],
    undefined,
    'tokens travel in the Authorization header, not in cookies',
  );
});

test('a CORS preflight for an API call succeeds for the front end', async () => {
  const res = await request(buildApp())
    .options('/api/v1/messages/analyze')
    .set('Origin', FRONTEND)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'authorization,content-type');
  assert.equal(res.status, 204);
  assert.equal(res.headers['access-control-allow-origin'], FRONTEND);
  assert.match(res.headers['access-control-allow-methods'], /POST/);
  assert.match(res.headers['access-control-allow-methods'], /PATCH/);
  assert.match(res.headers['access-control-allow-headers'], /Authorization/);
});

test('CORS_ORIGIN changes the allowed origin', async () => {
  const app = buildApp({ env: { CORS_ORIGIN: 'https://app.example.com' } });
  const res = await request(app).get('/health').set('Origin', 'https://app.example.com');
  assert.equal(res.headers['access-control-allow-origin'], 'https://app.example.com');
});

test('the registry lists the eight modules in order', () => {
  assert.deepEqual(
    [...MODULE_NAMES],
    ['auth', 'messages', 'complaints', 'family', 'notifications', 'stats', 'education', 'admin'],
  );
  assert.deepEqual(registeredModules.map((module) => module.name), [...MODULE_NAMES]);
  for (const module of registeredModules) assert.equal(typeof module.createRouter, 'function');
});

test('a module gets the shared dependencies and is mounted under /api/v1', async () => {
  let received;
  const extra = {
    name: 'extra',
    createRouter: (deps) => {
      received = deps;
      const { authenticate, requirePermission, paginate, parsePagination } = deps;
      return Router().get('/extras', authenticate, requirePermission('education:read'), (req, res) =>
        res.json(paginate(['a', 'b', 'c'], parsePagination(req.query))),
      );
    },
  };
  const app = buildApp({ modules: [extra] });

  for (const key of ['authenticate', 'requirePermission', 'validate', 'paginate', 'parsePagination']) {
    assert.equal(typeof received[key], 'function', key);
  }
  assert.ok(Object.isFrozen(received.config));

  const res = await request(app).get('/api/v1/extras?limit=2').set(bearer('user'));
  assert.deepEqual(res.body, { items: ['a', 'b'], page: 1, limit: 2, total: 3 });
  assert.equal((await request(app).get('/extras').set(bearer('user'))).status, 404);
  assert.equal((await request(app).get('/api/v1/extras')).status, 401);
});

test('a module that does not return a router is rejected at start-up', () => {
  assert.throws(
    () => buildApp({ modules: [{ name: 'bad', createRouter: () => ({}) }] }),
    /module "bad" must return an express.Router/,
  );
});

test('unreadable roles answer 503 SERVICE_UNAVAILABLE without leaking the cause', async () => {
  const rolesRepository = {
    getPermissions: async () => {
      throw new Error('connect ECONNREFUSED mongo:27017');
    },
  };
  const app = buildApp({ rolesRepository, mongoStatus: () => 'down' });

  const res = await request(app).get('/api/v1/users/me').set(bearer('user'));
  assert.equal(res.status, 503);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, 'SERVICE_UNAVAILABLE');
  assert.equal(res.body.details, null);
  assert.equal(res.body.requestId, res.headers['x-request-id']);
  assert.doesNotMatch(JSON.stringify(res.body), /ECONNREFUSED|mongo/i);

  // The gateway itself stays up: /health reports the outage, public and
  // unauthenticated requests are answered as usual.
  const health = await request(app).get('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'degraded');
  assert.equal(health.body.services.mongo, 'down');
  assert.equal((await request(app).get('/api/v1/users/me')).status, 401);
});
