// Records the tests seed into a store: the user, admin, session and devices
// the contract examples talk about, so that the auth operations answer with
// real data in the contract test and in the module tests.
import bcrypt from 'bcryptjs';
import { sha256Hex } from '../src/lib/tokens.js';
import { ADMIN_ID, USER_ID } from './helpers.js';

const at = (iso) => new Date(iso);
const PREFERENCES = { notifications: { email: true, inApp: true }, shareMessageText: false };

// The credentials of the contract examples (POST /auth/register and /auth/login).
// Demo values from contracts/openapi/gateway.yaml, used only by the tests.
export const CONTRACT_USER = Object.freeze({
  id: USER_ID,
  email: 'ayse.demo@example.com',
  password: 'GucluParola123', // NOSONAR: contract example, not a real credential
  fullName: 'Ayşe Demo',
});
export const CONTRACT_ADMIN = Object.freeze({
  id: ADMIN_ID,
  email: 'admin.demo@example.com',
  password: 'YoneticiParola123', // NOSONAR: test-only demo account
  fullName: 'Admin Demo',
});
// The refresh token of the POST /auth/refresh request example.
export const CONTRACT_REFRESH_TOKEN = '9b1f6c2e4a8d47f0b3e5c7a91d2f4e6b8a0c2e4f6a8b0d2e4f6a8c0e2f4a6b8c';

// Cost 4 keeps the tests fast; bcrypt.compare reads the cost from the hash.
const hashOf = (password) => bcrypt.hashSync(password, 4);
const USER_HASH = hashOf(CONTRACT_USER.password);
const ADMIN_HASH = hashOf(CONTRACT_ADMIN.password);

/**
 * Empties the store and seeds it. `withUser: false` leaves the contract user
 * out, so that registering the example e-mail succeeds.
 */
export async function seedStore(store, { withUser = true } = {}) {
  await store.reset();
  const created = at('2026-11-20T10:00:00Z');
  if (withUser) {
    await store.users.insert({ ...CONTRACT_USER, passwordHash: USER_HASH, role: 'user', preferences: PREFERENCES, createdAt: created });
    await store.devices.upsert({ id: '6650a0000000000000000071', userId: USER_ID, deviceKey: 'web-7f3c2a91', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', at: at('2026-12-09T09:12:00Z') });
    await store.devices.upsert({ id: '6650a0000000000000000072', userId: USER_ID, deviceKey: 'android-1c9e', userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0', at: at('2026-12-01T18:00:00Z') });
    await store.sessions.create({
      userId: USER_ID,
      deviceId: '6650a0000000000000000071',
      refreshTokenHash: sha256Hex(CONTRACT_REFRESH_TOKEN),
      expiresAt: at('2099-01-01T00:00:00Z'),
      createdAt: created,
    });
  }
  await store.users.insert({ ...CONTRACT_ADMIN, passwordHash: ADMIN_HASH, role: 'admin', preferences: PREFERENCES, createdAt: created });
}
