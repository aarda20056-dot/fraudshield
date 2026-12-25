import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config/index.js';

const SECRET = 'a-development-secret-of-32-chars-or-more';

test('defaults apply when only the required variables are set', () => {
  const config = loadConfig({ JWT_SECRET: SECRET });
  assert.equal(config.port, 8080);
  assert.equal(config.nodeEnv, 'development');
  assert.equal(config.modelBackend, 'stub');
  assert.equal(config.safeBrowsingMode, 'mock');
  assert.equal(config.mongoUri, null);
  assert.equal(config.corsOrigin, 'http://localhost:5173');
  assert.equal(config.logLevel, 'info');
  assert.match(config.openapiPath, /contracts[\\/]openapi[\\/]gateway\.yaml$/);
  assert.equal(config.loginRateLimit, 10);
  assert.equal(config.analyzeRateLimit, 30);
});

test('the rate limits can be changed or turned off with 0, but not set below 0', () => {
  const config = loadConfig({ JWT_SECRET: SECRET, LOGIN_RATE_LIMIT: '5', ANALYZE_RATE_LIMIT: '0' });
  assert.equal(config.loginRateLimit, 5);
  assert.equal(config.analyzeRateLimit, 0);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, LOGIN_RATE_LIMIT: '-1' }), /LOGIN_RATE_LIMIT/);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, ANALYZE_RATE_LIMIT: 'many' }), /ANALYZE_RATE_LIMIT/);
});

test('values are read from the environment map and the result is frozen', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    PORT: '9090',
    MODEL_BACKEND: 'real',
    SAFE_BROWSING_MODE: 'live',
    MONGO_URI: 'mongodb://gateway_rw:pw@mongo:27017/fraudshield?authSource=fraudshield',
    JWT_SECRET: SECRET,
    CORS_ORIGIN: 'https://app.example.com',
    LOG_LEVEL: 'warn',
    OPENAPI_PATH: '/app/contracts/openapi/gateway.yaml',
  });
  assert.equal(config.port, 9090);
  assert.equal(config.nodeEnv, 'production');
  assert.equal(config.modelBackend, 'real');
  assert.equal(config.safeBrowsingMode, 'live');
  assert.equal(config.corsOrigin, 'https://app.example.com');
  assert.equal(config.logLevel, 'warn');
  assert.equal(config.openapiPath, '/app/contracts/openapi/gateway.yaml');
  assert.ok(Object.isFrozen(config));
  assert.throws(() => {
    config.port = 1;
  }, TypeError);
});

test('JWT_SECRET is required in every NODE_ENV and must be at least 32 characters', () => {
  assert.throws(() => loadConfig({}), /JWT_SECRET: is required/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', MONGO_URI: 'mongodb://m/db' }), /JWT_SECRET: is required/);
  assert.throws(() => loadConfig({ JWT_SECRET: 'short' }), /JWT_SECRET: must be at least 32 characters/);
  assert.throws(() => loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'short' }), /JWT_SECRET/);
  // No built-in key, not even for tests: an empty value is "not set".
  assert.throws(() => loadConfig({ NODE_ENV: 'test' }), /JWT_SECRET: is required/);
  assert.throws(() => loadConfig({ NODE_ENV: 'test', JWT_SECRET: '' }), /JWT_SECRET: is required/);
});

test('in tests MONGO_URI is optional and the log is silent', () => {
  const config = loadConfig({ NODE_ENV: 'test', JWT_SECRET: SECRET });
  assert.equal(config.jwtSecret, SECRET);
  assert.equal(config.mongoUri, null);
  assert.equal(config.logLevel, 'silent');
});

test('CORS_ORIGIN must be an exact http(s) origin', () => {
  for (const origin of ['http://localhost:5173', 'https://app.example.com', 'http://127.0.0.1:8081']) {
    assert.equal(loadConfig({ JWT_SECRET: SECRET, CORS_ORIGIN: origin }).corsOrigin, origin);
  }
  // A browser never sends these as Origin, so they would silently break CORS.
  for (const origin of [
    'http://localhost:5173/',
    'http://localhost:5173/app',
    'http://localhost:5173?x=1',
    'HTTP://LOCALHOST:5173',
    'https://app.example.com:443',
    'ftp://files.example.com',
    'localhost:5173',
    'null',
    '*',
    'http://a.example,http://b.example',
  ]) {
    assert.throws(() => loadConfig({ JWT_SECRET: SECRET, CORS_ORIGIN: origin }), /CORS_ORIGIN: must be an http\(s\) origin/, origin);
  }
});

test('MONGO_URI is required in production', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'production', JWT_SECRET: SECRET }),
    /MONGO_URI: is required in production/,
  );
});

test('empty strings count as not set', () => {
  const config = loadConfig({ JWT_SECRET: SECRET, PORT: '', MONGO_URI: '', CORS_ORIGIN: '' });
  assert.equal(config.port, 8080);
  assert.equal(config.mongoUri, null);
  assert.equal(config.corsOrigin, 'http://localhost:5173');
});

test('invalid values are rejected and the message does not echo secrets', () => {
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, MODEL_BACKEND: 'fake' }), /MODEL_BACKEND/);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, SAFE_BROWSING_MODE: 'on' }), /SAFE_BROWSING_MODE/);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, PORT: 'abc' }), /PORT/);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, PORT: '70000' }), /PORT/);
  assert.throws(() => loadConfig({ JWT_SECRET: SECRET, CORS_ORIGIN: '*' }), /CORS_ORIGIN/);
  assert.throws(
    () => loadConfig({ JWT_SECRET: SECRET, MONGO_URI: 'postgres://user:hunter2@db/x' }),
    (err) => /MONGO_URI/.test(err.message) && !err.message.includes('hunter2'),
  );
  assert.throws(
    () => loadConfig({ JWT_SECRET: 'tooshort-secret' }),
    (err) => !err.message.includes('tooshort-secret'),
  );
});

test('LINK_CHECK_URL defaults to the compose service and must be http(s)', () => {
  const secret = { JWT_SECRET: 'x'.repeat(32) };
  assert.equal(loadConfig(secret).linkCheckUrl, 'http://link-check:3001');
  assert.equal(loadConfig({ ...secret, LINK_CHECK_URL: 'http://127.0.0.1:3001' }).linkCheckUrl, 'http://127.0.0.1:3001');
  assert.throws(() => loadConfig({ ...secret, LINK_CHECK_URL: 'ftp://link-check' }), /LINK_CHECK_URL/);
});
