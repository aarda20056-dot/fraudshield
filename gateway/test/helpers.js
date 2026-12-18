// Shared test helpers: an app built with fakes (no MongoDB, no network),
// the contract, the permission table of docs/api-conventions.md and tokens.
import { readFileSync } from 'node:fs';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import exampleAnalysis from '../src/modules/messages/mocks/analyzeMessage.json' with { type: 'json' };
import { createMemoryStore } from '../src/data/memoryStore.js';
import { loadConfig } from '../src/config/index.js';
import { createLogger } from '../src/lib/logger.js';
import { loadOpenapiDocument } from '../src/lib/openapi.js';
import { createStaticRolesRepository } from '../src/lib/rolesRepository.js';
import { signAccessToken } from '../src/lib/tokens.js';

const fromRepoRoot = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

export const CONTRACT_PATH = fromRepoRoot('contracts/openapi/gateway.yaml');
export const CONVENTIONS_PATH = fromRepoRoot('docs/api-conventions.md');

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const USER_ID = '6650a0000000000000000001';
export const ADMIN_ID = '6650a0000000000000000002';

export const loadContract = () => loadOpenapiDocument(CONTRACT_PATH);

/**
 * Reads the permission table of docs/api-conventions.md (section 4):
 *   | `module:action` | endpoints | ✓ or – (user) | ✓ or – (admin) |
 * and returns { user: [...], admin: [...] }.
 */
export function readPermissionTable() {
  const roles = { user: [], admin: [] };
  for (const line of readFileSync(CONVENTIONS_PATH, 'utf8').split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    const permission = /^`([a-z]+:[a-z]+(?:-[a-z]+)*)`$/.exec(cells[1] ?? '')?.[1];
    if (!permission) continue;
    if (cells[3] === '✓') roles.user.push(permission);
    if (cells[4] === '✓') roles.admin.push(permission);
  }
  if (roles.admin.length === 0) throw new Error('The permission table was not found in api-conventions.md');
  return roles;
}

// Signing key of the test apps. It exists only here: the gateway itself has
// no built-in secret and refuses to start without JWT_SECRET.
export const TEST_JWT_SECRET = 'gateway-test-suite-signing-key-0123456789';

/**
 * A config for tests; `env` overrides or adds environment variables. The
 * rate limits are off here, so that tests may log in or analyze as often as
 * they need; test/rateLimit.test.js turns them on.
 */
export const buildConfig = (env = {}) =>
  loadConfig({
    NODE_ENV: 'test', JWT_SECRET: TEST_JWT_SECRET, LINK_CHECK_URL: 'http://127.0.0.1:1', NOTIFICATION_URL: 'http://127.0.0.1:1',
    LOGIN_RATE_LIMIT: '0', ANALYZE_RATE_LIMIT: '0', ...env,
  });

/** A pino logger that keeps its JSON lines in memory: { logger, lines }. */
export function createMemoryLogger(level = 'info') {
  const lines = [];
  const destination = new Writable({
    write(chunk, encoding, done) {
      for (const line of chunk.toString().split('\n')) {
        if (line.trim()) lines.push(JSON.parse(line));
      }
      done();
    },
  });
  return { logger: createLogger({ level, destination }), lines };
}

/**
 * A stand-in for the notification service that accepts every event with 202
 * and keeps them in `events` ([{ event, requestId }]). `fail: true` makes
 * every send throw, as the real client does when the service is down.
 */
export function acceptingNotificationClient({ fail = false } = {}) {
  const events = [];
  return {
    events,
    async send(event, { requestId } = {}) {
      if (fail) throw new Error('notification service: unreachable');
      events.push({ event: structuredClone(event), requestId });
      return { notificationIds: ['6650a0000000000000000141'], recipientCount: 1 };
    },
    // Read marks (K3-09): the record is someone's in_app notification, read now.
    async markRead(id) {
      if (fail) throw new Error('notification service: unreachable');
      return { id, readAt: '2026-12-09T09:40:00.000Z' };
    },
    async markAllRead() {
      if (fail) throw new Error('notification service: unreachable');
      return { updatedCount: 0 };
    },
  };
}

/**
 * Builds the gateway app the way server.js does, with fakes instead of
 * MongoDB: the roles come from the documented permission table unless
 * `roles` ({ roleName: [permission] }) is given, and the data lives in an
 * in-memory store (pass `store` to inspect or seed it).
 */
export function buildApp({ env, roles = readPermissionTable(), ...overrides } = {}) {
  const config = overrides.config ?? buildConfig(env);
  return createApp({
    config,
    rolesRepository: createStaticRolesRepository(roles),
    mongoStatus: () => 'up',
    store: createMemoryStore(),
    analyze: async () => exampleAnalysis,
    notificationClient: acceptingNotificationClient(),
    ...overrides,
  });
}

/** A signed access token for tests. `expiresIn` is in seconds and may be negative. */
export function tokenFor(role, { sub, expiresIn = 300, secret = buildConfig().jwtSecret } = {}) {
  return signAccessToken({ sub: sub ?? (role === 'admin' ? ADMIN_ID : USER_ID), role }, secret, {
    expiresIn,
  });
}

export const bearer = (role, options) => ({ Authorization: `Bearer ${tokenFor(role, options)}` });
