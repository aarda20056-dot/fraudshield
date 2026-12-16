// family module (K3-07). Two parts:
//
//   1. The module against the contract, in isolation: the operations are read
//      from the contract (tag "family"); 401, permissions, path and body
//      validation are checked per operation on the seeded contract records.
//   2. The family flow on real data: group, invite, accept, membership and
//      every documented error. The same suite runs on the in-memory store and,
//      when TEST_MONGO_URI is set (CI), on MongoDB with Kişi 4's validators
//      (test/mongo.js), so the documents written must pass them.
//
// GET /family-alerts (K3-09) is checked in both parts as well.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createMemoryStore } from '../../src/data/memoryStore.js';
import { createMongoStore } from '../../src/data/mongoStore.js';
import { listOperations } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/family/index.js';
import { INVITE_TTL_MS } from '../../src/modules/family/handlers.js';
import { CONTRACT_FAMILY, CONTRACT_USER, seedStore } from '../fixtures.js';
import { bearer, buildApp, loadContract, readPermissionTable, USER_ID, UUID_PATTERN } from '../helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from '../mongo.js';

const API = '/api/v1';
const modules = [{ name: 'family', createRouter }];
const operations = listOperations(loadContract()).filter((op) => op.tag === 'family');

function assertErrorBody(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.match(res.body.requestId, UUID_PATTERN);
}

/** A notification service stand-in: records events, or fails while `fail` is set. */
function fakeNotifications() {
  return {
    events: [],
    fail: false,
    async send(event, { requestId } = {}) {
      if (this.fail) throw new Error('notification service: unreachable');
      this.events.push({ event: structuredClone(event), requestId });
      return { notificationIds: ['6650a0000000000000000141'], recipientCount: 1 };
    },
  };
}

// ---------------------------------------------------------------- 1. contract

describe('family module against the contract', () => {
  const store = createMemoryStore();
  const app = buildApp({ modules, store });
  const restrictedApp = buildApp({ modules, store, roles: { ...readPermissionTable(), nopermission: [] } });
  beforeEach(async () => seedStore(store, { withFamily: true }));

  // The sample path values and bodies; the paths come from the contract.
  const CALLS = {
    createFamilyGroup: { body: { name: 'Demir Ailesi' } },
    getMyFamilyGroups: {},
    inviteFamilyMember: { params: { id: CONTRACT_FAMILY.groupId }, body: { email: 'mehmet.demo@example.com' } },
    acceptFamilyInvite: { params: { token: CONTRACT_FAMILY.inviteToken } },
    removeFamilyMember: { params: { id: CONTRACT_FAMILY.groupId, userId: CONTRACT_FAMILY.guardianId } },
    listFamilyAlerts: {},
  };

  function send(target, op, { headers = {}, withBody = true } = {}) {
    const { params = {}, body } = CALLS[op.operationId];
    const path = op.path.replace(/\{(\w+)\}/g, (placeholder, name) => params[name]);
    let req = request(target)[op.method](`${API}${path}`).set(headers);
    if (withBody && body) req = req.send(body);
    return req;
  }

  test('the contract has six family operations, all x-role user with a family: permission', () => {
    assert.deepEqual(operations.map((op) => op.operationId).sort(), Object.keys(CALLS).sort());
    for (const op of operations) {
      assert.equal(op.role, 'user', `${op.operationId}: x-role`);
      assert.match(op.permission, /^family:/, `${op.operationId}: x-permission`);
    }
  });

  for (const op of operations) {
    const name = `${op.method.toUpperCase()} ${op.path} (${op.operationId})`;

    test(`${name} answers 401 without a token`, async () => {
      assertErrorBody(await send(app, op, { withBody: false }), 401, 'UNAUTHORIZED');
    });

    test(`${name} requires the permission ${op.permission}`, async () => {
      const res = await send(restrictedApp, op, { headers: bearer('nopermission') });
      assertErrorBody(res, 403, 'FORBIDDEN');
      assert.deepEqual(res.body.details, { permission: op.permission });
    });
  }

  test('POST /family-groups validates the body', async () => {
    const post = (body) => request(app).post(`${API}/family-groups`).set(bearer('user')).send(body);
    for (const body of [{}, { name: '' }, { name: 'x'.repeat(81) }, { name: 'Aile', ownerId: USER_ID }]) {
      assertErrorBody(await post(body), 400, 'VALIDATION_ERROR');
    }
  });

  test('POST /family-groups/{id}/invites validates the body before anything is written', async () => {
    const post = (body) =>
      request(app).post(`${API}/family-groups/${CONTRACT_FAMILY.groupId}/invites`).set(bearer('user')).send(body);
    const issuePaths = (res) => res.body.details.issues.map((issue) => issue.path).sort();
    for (const [body, paths] of [
      [{}, ['email']],
      [{ email: 'not-an-email' }, ['email']],
      [{ email: `${'a'.repeat(250)}@example.com` }, ['email']],
      [{ email: 'mehmet.demo@example.com', role: 'protected' }, ['role']],
    ]) {
      const res = await post(body);
      assertErrorBody(res, 400, 'VALIDATION_ERROR');
      assert.deepEqual(issuePaths(res), paths);
    }
    assert.deepEqual((await store.familyGroups.findById(CONTRACT_FAMILY.groupId)).invites, []);
  });

  test('path parameters are validated: ObjectId for id and userId, 16-128 characters for the token', async () => {
    const cases = [
      request(app).post(`${API}/family-groups/not-an-id/invites`).send({ email: 'mehmet.demo@example.com' }),
      request(app).delete(`${API}/family-groups/${CONTRACT_FAMILY.groupId}/members/not-an-id`),
      request(app).delete(`${API}/family-groups/not-an-id/members/${CONTRACT_FAMILY.guardianId}`),
      request(app).post(`${API}/family-invites/short/accept`),
    ];
    for (const pending of cases) assertErrorBody(await pending.set(bearer('user')), 400, 'VALIDATION_ERROR');
  });

  test('GET /family-alerts validates page and limit; the founder (not a guardian) gets an empty list', async () => {
    const get = (query = '') => request(app).get(`${API}/family-alerts${query}`).set(bearer('user'));
    const first = await get();
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.deepEqual(first.body, { items: [], page: 1, limit: 20, total: 0 });
    for (const query of ['?page=0', '?limit=101', '?limit=abc']) {
      assertErrorBody(await get(query), 400, 'VALIDATION_ERROR');
    }
  });
});

// ------------------------------------- createForOwner on a duplicate key

describe('mongoStore.familyGroups.createForOwner', () => {
  const OWNER = '6650a0000000000000000001';
  const existing = {
    _id: { toHexString: () => '6650a00000000000000000aa' },
    name: 'Demir Ailesi',
    ownerId: { toHexString: () => OWNER },
    members: [],
    invites: [],
    createdAt: new Date('2026-12-01T10:00:00Z'),
  };
  function storeWhoseUpsertFails(error, found = existing) {
    const collection = {
      findOneAndUpdate: async () => {
        throw error;
      },
      findOne: async () => found,
    };
    return createMongoStore({ collection: () => collection });
  }

  test('a duplicate-key error (11000) becomes { created: false } with the existing group, so the handler answers 409', async () => {
    const store = storeWhoseUpsertFails(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    const { group, created } = await store.familyGroups.createForOwner({ name: 'Başka', ownerId: OWNER, joinedAt: new Date() });
    assert.equal(created, false);
    assert.equal(group.id, '6650a00000000000000000aa');
    assert.equal(group.ownerId, OWNER);
  });

  test('other errors, and a duplicate key with no group to find, are passed on', async () => {
    const other = Object.assign(new Error('timeout'), { code: 50 });
    await assert.rejects(storeWhoseUpsertFails(other).familyGroups.createForOwner({ name: 'A', ownerId: OWNER, joinedAt: new Date() }), other);
    const dup = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    await assert.rejects(storeWhoseUpsertFails(dup, null).familyGroups.createForOwner({ name: 'A', ownerId: OWNER, joinedAt: new Date() }), dup);
  });
});

// -------------------------------------------------------------- 2. the flow

const TARGETS = [
  {
    name: 'in-memory store',
    async open() {
      return { store: createMemoryStore(), close: async () => {} };
    },
  },
  {
    name: 'MongoDB (Kişi 4 validators)',
    skip: TEST_MONGO_URI ? false : 'TEST_MONGO_URI is not set',
    async open() {
      const database = await openTestDatabase();
      // One group per owner: the unique index Kişi 4 adds to db/init in #138
      // (same keys and options, default name ownerId_1). Created here as well
      // so that the test does not wait for #138; once it is in db/init this
      // call finds the same index and does nothing.
      await database.db.collection('family_groups').createIndex({ ownerId: 1 }, { unique: true });
      const store = Object.assign(createMongoStore(database.db), { reset: database.clear });
      return { store, close: database.close };
    },
  },
];

// Ayşe (the contract user) founds the group; Mehmet and Zeynep are invited.
const AYSE = { id: USER_ID, email: CONTRACT_USER.email, fullName: CONTRACT_USER.fullName };
const MEHMET = { id: '6650a0000000000000000003', email: 'mehmet.demo@example.com', fullName: 'Mehmet Demo' };
const ZEYNEP = { id: '6650a0000000000000000004', email: 'zeynep.demo@example.com', fullName: 'Zeynep Demo' };
const PASSWORD_HASH = bcrypt.hashSync('DenemeParola123', 4); // NOSONAR: test-only hash
const as = (person) => bearer('user', { sub: person.id });

for (const target of TARGETS) {
  describe(`family flow on the ${target.name}`, { skip: target.skip }, () => {
    let env;
    let store;
    let app;
    const notifications = fakeNotifications();

    before(async () => {
      env = await target.open();
      store = env.store;
      app = buildApp({ modules, store, notificationClient: notifications });
    });
    after(async () => env?.close());
    beforeEach(async () => {
      await seedStore(store);
      for (const person of [MEHMET, ZEYNEP]) {
        await store.users.insert({
          ...person,
          passwordHash: PASSWORD_HASH,
          role: 'user',
          preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
          createdAt: new Date('2026-11-21T10:00:00Z'),
        });
      }
      notifications.events.length = 0;
      notifications.fail = false;
    });

    const createGroup = (person = AYSE, name = 'Demir Ailesi') =>
      request(app).post(`${API}/family-groups`).set(as(person)).send({ name });
    const invite = (groupId, email, person = AYSE) =>
      request(app).post(`${API}/family-groups/${groupId}/invites`).set(as(person)).send({ email });
    const accept = (token, person) => request(app).post(`${API}/family-invites/${token}/accept`).set(as(person));
    const mine = (person) => request(app).get(`${API}/family-groups/mine`).set(as(person));
    const remove = (groupId, userId, person) =>
      request(app).delete(`${API}/family-groups/${groupId}/members/${userId}`).set(as(person));
    const lastToken = () => notifications.events.at(-1).event.payload.token;

    async function groupWithGuardian() {
      const groupId = (await createGroup()).body.id;
      await invite(groupId, MEHMET.email);
      assert.equal((await accept(lastToken(), MEHMET)).status, 200);
      return groupId;
    }

    test('POST /family-groups: the founder is the protected member; a second group is 409', async () => {
      const res = await createGroup(AYSE, '  Demir Ailesi  ');
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.match(res.body.id, /^[0-9a-f]{24}$/);
      assert.equal(res.body.name, 'Demir Ailesi');
      assert.equal(res.body.ownerId, AYSE.id);
      assert.equal(res.body.myRole, 'protected');
      assert.deepEqual(
        res.body.members.map(({ userId, fullName, role }) => ({ userId, fullName, role })),
        [{ userId: AYSE.id, fullName: AYSE.fullName, role: 'protected' }],
      );
      assert.deepEqual(res.body.pendingInvites, []);

      const again = await createGroup(AYSE, 'Başka');
      assertErrorBody(again, 409, 'FAMILY_GROUP_ALREADY_EXISTS');
      assert.deepEqual(again.body.details, { groupId: res.body.id });
      // Being a guardian elsewhere does not stop a user from founding a group.
      await invite(res.body.id, MEHMET.email);
      await accept(lastToken(), MEHMET);
      assert.equal((await createGroup(MEHMET, 'Yılmaz Ailesi')).status, 201);
    });

    test('POST /family-groups: five simultaneous first requests make one group; the others are 409', async () => {
      const answers = await Promise.all(Array.from({ length: 5 }, (_, i) => createGroup(AYSE, `Demir Ailesi ${i}`)));
      assert.deepEqual(answers.map((res) => res.status).sort(), [201, 409, 409, 409, 409]);
      const created = answers.find((res) => res.status === 201);
      for (const res of answers.filter((r) => r.status === 409)) {
        assertErrorBody(res, 409, 'FAMILY_GROUP_ALREADY_EXISTS');
        assert.deepEqual(res.body.details, { groupId: created.body.id });
      }
      const groups = await store.familyGroups.listByMember(AYSE.id);
      assert.deepEqual(groups.map((group) => group.id), [created.body.id]);
    });

    test('POST /family-groups/{id}/invites: 7-day single-use token, FAMILY_INVITE with the request id, no token in the answer', async () => {
      const groupId = (await createGroup()).body.id;
      const res = await invite(groupId, 'Mehmet.Demo@Example.com');
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(Object.keys(res.body).sort(), ['email', 'expiresAt', 'role']);
      assert.equal(res.body.email, MEHMET.email);
      assert.equal(res.body.role, 'guardian');

      const [stored] = (await store.familyGroups.findById(groupId)).invites;
      assert.match(stored.token, /^[0-9a-f]{64}$/);
      assert.equal(stored.acceptedAt, null);
      assert.equal(stored.expiresAt.toISOString(), res.body.expiresAt);
      const ttl = stored.expiresAt.getTime() - Date.now();
      assert.ok(Math.abs(ttl - INVITE_TTL_MS) < 60_000, `expires in 7 days (${ttl} ms)`);

      assert.deepEqual(notifications.events, [
        {
          event: { eventType: 'FAMILY_INVITE', userId: AYSE.id, payload: { groupId, email: MEHMET.email, token: stored.token } },
          requestId: res.headers['x-request-id'],
        },
      ]);
    });

    test('invites: a guardian gets 403, a non-member 404, an open invite or a member 409', async () => {
      const groupId = await groupWithGuardian();
      const byGuardian = await invite(groupId, ZEYNEP.email, MEHMET);
      assertErrorBody(byGuardian, 403, 'FORBIDDEN');
      assert.equal(byGuardian.body.message, 'Yalnızca grubu kuran kişi davet gönderebilir.');
      assertErrorBody(await invite(groupId, ZEYNEP.email, ZEYNEP), 404, 'NOT_FOUND');
      assertErrorBody(await invite('6650a00000000000000000ff', ZEYNEP.email), 404, 'NOT_FOUND');

      assertErrorBody(await invite(groupId, MEHMET.email), 409, 'FAMILY_MEMBER_ALREADY_EXISTS');
      assertErrorBody(await invite(groupId, AYSE.email), 409, 'FAMILY_MEMBER_ALREADY_EXISTS');
      const first = await invite(groupId, ZEYNEP.email);
      const pending = await invite(groupId, 'ZEYNEP.demo@example.com');
      assertErrorBody(pending, 409, 'FAMILY_INVITE_ALREADY_PENDING');
      assert.deepEqual(pending.body.details, { email: ZEYNEP.email, expiresAt: first.body.expiresAt });
      // Only the accepted invite and Zeynep's open one are stored.
      assert.equal((await store.familyGroups.findById(groupId)).invites.length, 2);
    });

    test('an e-mail without an account can be invited; the invite waits for registration', async () => {
      const groupId = (await createGroup()).body.id;
      const res = await invite(groupId, 'yeni.kisi@example.com');
      assert.equal(res.status, 201);
      assert.equal(notifications.events[0].event.payload.email, 'yeni.kisi@example.com');
    });

    test('when the notification service fails the invite is pulled again and the answer is 502', async () => {
      const groupId = (await createGroup()).body.id;
      notifications.fail = true;
      assertErrorBody(await invite(groupId, MEHMET.email), 502, 'NOTIFICATION_SERVICE_UNAVAILABLE');
      assert.deepEqual((await store.familyGroups.findById(groupId)).invites, []);
      // No half invite: the same e-mail can be invited again at once.
      notifications.fail = false;
      assert.equal((await invite(groupId, MEHMET.email)).status, 201);
    });

    test('GET /family-groups/mine: both members with their roles; open invites only for the founder, never the token', async () => {
      const groupId = await groupWithGuardian();
      await invite(groupId, ZEYNEP.email);

      const owner = await mine(AYSE);
      assert.equal(owner.status, 200);
      assert.equal(owner.body.items.length, 1);
      const [group] = owner.body.items;
      assert.equal(group.myRole, 'protected');
      assert.deepEqual(
        group.members.map(({ userId, fullName, role }) => ({ userId, fullName, role })),
        [
          { userId: AYSE.id, fullName: AYSE.fullName, role: 'protected' },
          { userId: MEHMET.id, fullName: MEHMET.fullName, role: 'guardian' },
        ],
      );
      assert.deepEqual(group.pendingInvites.map((i) => [i.email, i.role]), [[ZEYNEP.email, 'guardian']]);
      assert.ok(!JSON.stringify(owner.body).includes(lastToken()), 'no token in the answer');

      const guardian = await mine(MEHMET);
      assert.equal(guardian.body.items[0].myRole, 'guardian');
      assert.deepEqual(guardian.body.items[0].pendingInvites, []);
      assert.deepEqual((await mine(ZEYNEP)).body, { items: [] });
    });

    test('expired invites are neither pending nor acceptable', async () => {
      await store.familyGroups.insert({
        id: '6650a0000000000000000061',
        name: 'Eski Davet',
        ownerId: AYSE.id,
        members: [{ userId: AYSE.id, role: 'protected', joinedAt: new Date('2026-11-01T10:00:00Z') }],
        invites: [{ email: MEHMET.email, token: 'e'.repeat(64), role: 'guardian', expiresAt: new Date('2026-11-08T10:00:00Z') }],
        createdAt: new Date('2026-11-01T10:00:00Z'),
      });
      assert.deepEqual((await mine(AYSE)).body.items[0].pendingInvites, []);
      assertErrorBody(await accept('e'.repeat(64), MEHMET), 404, 'NOT_FOUND');
      // An expired invite does not block a new one to the same e-mail.
      assert.equal((await invite('6650a0000000000000000061', MEHMET.email)).status, 201);
    });

    test('POST /family-invites/{token}/accept: the invitee joins as guardian and the invite is marked', async () => {
      const groupId = (await createGroup()).body.id;
      await invite(groupId, MEHMET.email);
      const token = lastToken();

      const res = await accept(token, MEHMET);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.groupId, groupId);
      assert.equal(res.body.groupName, 'Demir Ailesi');
      assert.equal(res.body.role, 'guardian');

      const group = await store.familyGroups.findById(groupId);
      assert.deepEqual(group.members.map((m) => [m.userId, m.role]), [[AYSE.id, 'protected'], [MEHMET.id, 'guardian']]);
      assert.equal(group.members[1].joinedAt.toISOString(), res.body.joinedAt);
      assert.ok(group.invites[0].acceptedAt instanceof Date, 'acceptedAt is set');
    });

    test('accept: a used token is 409, an unknown token 404, another e-mail 403', async () => {
      const groupId = (await createGroup()).body.id;
      await invite(groupId, MEHMET.email);
      const token = lastToken();

      const otherEmail = await accept(token, ZEYNEP);
      assertErrorBody(otherEmail, 403, 'FAMILY_INVITE_EMAIL_MISMATCH');
      assert.equal((await accept(token, MEHMET)).status, 200);
      assertErrorBody(await accept(token, MEHMET), 409, 'FAMILY_INVITE_ALREADY_ACCEPTED');
      assertErrorBody(await accept(token, ZEYNEP), 409, 'FAMILY_INVITE_ALREADY_ACCEPTED');
      assertErrorBody(await accept('f'.repeat(64), MEHMET), 404, 'NOT_FOUND');
      assert.equal((await store.familyGroups.findById(groupId)).members.length, 2);
    });

    test('accepting the same token twice at once leaves one member', async () => {
      const groupId = (await createGroup()).body.id;
      await invite(groupId, MEHMET.email);
      const token = lastToken();

      const answers = await Promise.all(Array.from({ length: 5 }, () => accept(token, MEHMET)));
      assert.deepEqual(answers.map((res) => res.status).sort(), [200, 409, 409, 409, 409]);
      for (const res of answers.filter((r) => r.status === 409)) {
        assert.ok(['FAMILY_INVITE_ALREADY_ACCEPTED', 'FAMILY_MEMBER_ALREADY_EXISTS'].includes(res.body.code));
      }
      const group = await store.familyGroups.findById(groupId);
      assert.equal(group.members.filter((m) => m.userId === MEHMET.id).length, 1);
    });

    test('DELETE members: the founder removes anyone but herself (409), a guardian only himself (403 otherwise)', async () => {
      const groupId = await groupWithGuardian();
      await invite(groupId, ZEYNEP.email);
      await accept(lastToken(), ZEYNEP);

      const otherGuardian = await remove(groupId, ZEYNEP.id, MEHMET);
      assertErrorBody(otherGuardian, 403, 'FORBIDDEN');
      assert.equal(otherGuardian.body.message, 'Bu üyeyi çıkarmaya yetkiniz yok.');
      assertErrorBody(await remove(groupId, AYSE.id, MEHMET), 403, 'FORBIDDEN');
      assertErrorBody(await remove(groupId, AYSE.id, AYSE), 409, 'FAMILY_OWNER_CANNOT_LEAVE');

      const self = await remove(groupId, MEHMET.id, MEHMET);
      assert.equal(self.status, 204);
      assert.equal(self.text, '');
      assert.equal((await remove(groupId, ZEYNEP.id, AYSE)).status, 204);

      const group = await store.familyGroups.findById(groupId);
      assert.deepEqual(group.members.map((m) => m.userId), [AYSE.id]);
      assert.deepEqual((await mine(MEHMET)).body, { items: [] });
    });

    test('DELETE members: 404 for a stranger, an unknown group or someone who is not a member', async () => {
      const groupId = await groupWithGuardian();
      assertErrorBody(await remove(groupId, MEHMET.id, ZEYNEP), 404, 'NOT_FOUND');
      assertErrorBody(await remove('6650a00000000000000000ff', MEHMET.id, AYSE), 404, 'NOT_FOUND');
      assertErrorBody(await remove(groupId, ZEYNEP.id, AYSE), 404, 'NOT_FOUND');
    });

    test('a removed guardian can be invited and accepted again', async () => {
      const groupId = await groupWithGuardian();
      assert.equal((await remove(groupId, MEHMET.id, AYSE)).status, 204);
      assert.equal((await invite(groupId, MEHMET.email)).status, 201);
      assert.equal((await accept(lastToken(), MEHMET)).status, 200);
      const group = await store.familyGroups.findById(groupId);
      assert.deepEqual(group.members.map((m) => [m.userId, m.role]), [[AYSE.id, 'protected'], [MEHMET.id, 'guardian']]);
    });

    // ------------------------------------------------ GET /family-alerts

    const alerts = (person, query = '') => request(app).get(`${API}/family-alerts${query}`).set(as(person));
    const setShare = (person, shareMessageText) =>
      store.users.updatePreferences(
        person.id,
        { notifications: { email: true, inApp: true }, shareMessageText },
        new Date(),
      );
    const ms = (date, delta) => new Date(date.getTime() + delta);

    /** A messages document as the messages module writes it (Kişi 4's validator). */
    let messageSeq = 0;
    async function message(owner, createdAt, { riskLevel = 'high', riskScore = 92, label = 'fraud', text } = {}) {
      messageSeq += 1;
      const id = `6650a00000000000000005${String(messageSeq).padStart(2, '0')}`;
      await store.messages.insert({
        id,
        userId: owner.id,
        channel: 'sms',
        sender: '+905550000000',
        senderKind: 'phone',
        countryCode: 'TR',
        text: text ?? `Mesaj ${messageSeq}: hesabınız askıya alındı, https://ornek-banka.example/giris`,
        analysis: { label, riskScore, riskLevel, modelVersion: 'tfidf-lr-v1' },
        links: [],
        createdAt,
      });
      return id;
    }
    const joinedAtOf = async (groupId, person) =>
      (await store.familyGroups.findById(groupId)).members.find((m) => m.userId === person.id).joinedAt;

    test('GET /family-alerts: the guardian sees the high-risk messages after joining, newest first, without text', async () => {
      const groupId = await groupWithGuardian();
      const joined = await joinedAtOf(groupId, MEHMET);
      await message(AYSE, ms(joined, -60_000)); // before Mehmet joined
      const older = await message(AYSE, ms(joined, 1_000));
      const newer = await message(AYSE, ms(joined, 2_000), { riskScore: 75, label: 'fraud' });
      await message(AYSE, ms(joined, 3_000), { riskLevel: 'medium', riskScore: 55, label: 'advertisement' });
      await message(MEHMET, ms(joined, 4_000)); // the guardian's own message

      const res = await alerts(MEHMET);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.total, 2);
      assert.deepEqual(res.body.items.map((item) => item.messageId), [newer, older]);
      assert.deepEqual(res.body.items[0], {
        messageId: newer,
        protectedUser: { userId: AYSE.id, fullName: AYSE.fullName },
        riskScore: 75,
        riskLevel: 'high',
        label: 'fraud',
        messageText: null,
        createdAt: ms(joined, 2_000).toISOString(),
      });

      const second = await alerts(MEHMET, '?page=2&limit=1');
      assert.deepEqual(
        { ids: second.body.items.map((i) => i.messageId), page: second.body.page, limit: second.body.limit, total: second.body.total },
        { ids: [older], page: 2, limit: 1, total: 2 },
      );
    });

    test("GET /family-alerts adds the text only while the protected member's shareMessageText is on", async () => {
      const groupId = await groupWithGuardian();
      const joined = await joinedAtOf(groupId, MEHMET);
      await message(AYSE, ms(joined, 1_000), { text: 'Kargonuz bekliyor: https://kargo.example/odeme' });

      assert.equal((await alerts(MEHMET)).body.items[0].messageText, null);
      await setShare(AYSE, true);
      assert.equal((await alerts(MEHMET)).body.items[0].messageText, 'Kargonuz bekliyor: https://kargo.example/odeme');
      await setShare(AYSE, false);
      assert.equal((await alerts(MEHMET)).body.items[0].messageText, null);
      // The guardian's own preference plays no part.
      await setShare(MEHMET, true);
      assert.equal((await alerts(MEHMET)).body.items[0].messageText, null);
    });

    test('GET /family-alerts: the founder, an outsider and a removed guardian get an empty list', async () => {
      const groupId = await groupWithGuardian();
      const joined = await joinedAtOf(groupId, MEHMET);
      await message(AYSE, ms(joined, 1_000));
      await setShare(AYSE, true);

      for (const person of [AYSE, ZEYNEP]) {
        assert.deepEqual((await alerts(person)).body, { items: [], page: 1, limit: 20, total: 0 });
      }
      assert.equal((await alerts(MEHMET)).body.total, 1);
      assert.equal((await remove(groupId, MEHMET.id, AYSE)).status, 204);
      assert.deepEqual((await alerts(MEHMET)).body, { items: [], page: 1, limit: 20, total: 0 });
    });

    test('GET /family-alerts reads messages, not notifications: the notification preferences change nothing', async () => {
      const groupId = await groupWithGuardian();
      const joined = await joinedAtOf(groupId, MEHMET);
      await message(AYSE, ms(joined, 1_000));
      await store.users.updatePreferences(
        MEHMET.id,
        { notifications: { email: false, inApp: false }, shareMessageText: false },
        new Date(),
      );
      assert.equal((await alerts(MEHMET)).body.total, 1);
    });
  });
}
