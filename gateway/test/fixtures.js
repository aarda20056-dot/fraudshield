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

// The family records the contract test calls the family operations against
// (K3-07). The path values are the ones the contract test derives from the
// contract: the ObjectId example for {id} and {userId}, and 16 'a's for the
// invite token, which has no example. The contract user owns the group and
// the guardian is someone else; a second group, owned by the admin, holds an
// open invite for the contract user's e-mail.
export const CONTRACT_FAMILY = Object.freeze({
  groupId: '6650a0000000000000000051',
  guardianId: '6650a0000000000000000051',
  otherGroupId: '6650a0000000000000000052',
  inviteToken: 'a'.repeat(16),
});
export const CONTRACT_GUARDIAN = Object.freeze({ id: CONTRACT_FAMILY.guardianId, email: 'zeynep.demo@example.com', fullName: 'Zeynep Demo' });

async function seedFamily(store, created) {
  await store.users.insert({ ...CONTRACT_GUARDIAN, passwordHash: USER_HASH, role: 'user', preferences: PREFERENCES, createdAt: created });
  await store.familyGroups.insert({
    id: CONTRACT_FAMILY.groupId,
    name: 'Demir Ailesi',
    ownerId: USER_ID,
    members: [
      { userId: USER_ID, role: 'protected', joinedAt: at('2026-12-01T18:00:00Z') },
      { userId: CONTRACT_FAMILY.guardianId, role: 'guardian', joinedAt: at('2026-12-01T18:20:00Z') },
    ],
    createdAt: at('2026-12-01T18:00:00Z'),
  });
  await store.familyGroups.insert({
    id: CONTRACT_FAMILY.otherGroupId,
    name: 'Yılmaz Ailesi',
    ownerId: ADMIN_ID,
    members: [{ userId: ADMIN_ID, role: 'protected', joinedAt: at('2026-12-02T10:00:00Z') }],
    invites: [{ email: CONTRACT_USER.email, token: CONTRACT_FAMILY.inviteToken, role: 'guardian', expiresAt: at('2099-01-01T00:00:00Z') }],
    createdAt: at('2026-12-02T10:00:00Z'),
  });
}

/**
 * Empties the store and seeds it. `withUser: false` leaves the contract user
 * out, so that registering the example e-mail succeeds; `withFamily: true`
 * adds the family groups above (needs the contract user).
 */
export async function seedStore(store, { withUser = true, withFamily = false } = {}) {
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
  if (withUser && withFamily) await seedFamily(store, created);
}
