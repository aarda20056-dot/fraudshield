// education and admin modules on MongoDB (K4-09). The test database carries
// Kişi 4's validators (test/mongo.js), so every document the gateway writes
// (user_feedback review, settings, audit_logs) must pass them. Answers are
// checked against the contract's response schemas. Without TEST_MONGO_URI the
// Mongo tests are skipped; the 503 test needs no database.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import express from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { createMongoStore } from '../../src/data/mongoStore.js';
import * as adminModule from '../../src/modules/admin/index.js';
import { createAdminService, THRESHOLDS_LOCK } from '../../src/modules/admin/service.js';
import * as educationModule from '../../src/modules/education/index.js';
import { createEducationService } from '../../src/modules/education/service.js';
import { ADMIN_ID, bearer, buildApp, CONTRACT_PATH, UUID_PATTERN } from '../helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from '../mongo.js';

const MODULES = [
  { name: 'education', createRouter: educationModule.createRouter },
  { name: 'admin', createRouter: adminModule.createRouter },
];

function validatedApp(deps) {
  const errors = [];
  const app = express();
  app.use(
    OpenApiValidator.middleware({
      apiSpec: CONTRACT_PATH,
      validateRequests: false,
      validateSecurity: false,
      ignoreUndocumented: true,
      validateResponses: {
        onError: (err, body, req) => errors.push(`${req.method} ${req.originalUrl}: ${err.message}`),
      },
    }),
  );
  app.use(buildApp({ modules: MODULES, ...deps }));
  return { app, errors };
}

test('without a database the education and admin endpoints answer 503', async () => {
  const { app } = validatedApp({ education: createEducationService(undefined), admin: createAdminService(undefined) });
  const calls = [
    ['get', '/education-contents', 'user'],
    ['get', '/education-contents/sifre-isteyen-mesajlar', 'user'],
    ['get', '/admin/feedback', 'admin'],
    ['get', '/admin/settings', 'admin'],
  ];
  for (const [method, path, role] of calls) {
    const res = await request(app)[method](`/api/v1${path}`).set(bearer(role));
    assert.equal(res.status, 503, path);
    assert.equal(res.body.code, 'SERVICE_UNAVAILABLE');
  }
});

const at = (iso) => new Date(iso);
const oid = (n) => new ObjectId(`6650a00000000000000${String(n).padStart(5, '0')}`);
const USER = oid(1);
const MESSAGE_FRAUD = oid(51);
const MESSAGE_AD = oid(52);
const FEEDBACK = { pending1: oid(161), pending2: oid(162), approved: oid(163), rejected: oid(164) };

function education(slug, publishedAt, extra = {}) {
  return {
    slug,
    title: `Başlık ${slug}`,
    summary: `Özet ${slug}`,
    body: `## ${slug}\nMetin`,
    categorySlug: extra.categorySlug ?? 'credential-request',
    tags: ['banka'],
    publishedAt,
    updatedAt: publishedAt ?? at('2026-12-01T00:00:00Z'),
  };
}

function message(_id, label) {
  return {
    _id,
    userId: USER,
    channel: 'sms',
    sender: '+905550000123',
    text: 'Metin',
    analysis: { label, riskScore: label === 'fraud' ? 90 : 10, riskLevel: label === 'fraud' ? 'high' : 'low', modelVersion: 'v1.0' },
    createdAt: at('2026-12-08T10:00:00Z'),
  };
}

function feedback(_id, messageId, status, createdAt, extra = {}) {
  return {
    _id,
    userId: USER,
    messageId,
    messageText: 'Bu hafta sonu tüm ürünlerde %40 indirim!',
    isCorrect: false,
    suggestedLabel: 'normal',
    note: 'Reklam değil.',
    status,
    reviewedBy: status === 'pending' ? null : oid(3),
    reviewedAt: status === 'pending' ? null : at('2026-12-09T11:00:00Z'),
    usedInModelVersion: null,
    createdAt,
    ...extra,
  };
}

async function seed(db) {
  await db.collection('education_contents').insertMany([
    education('sifre-isteyen-mesajlar', at('2026-11-25T08:00:00Z')),
    education('kargo-ucreti', at('2026-11-28T08:00:00Z'), { categorySlug: 'fake-delivery' }),
    education('taslak-icerik', null),
  ]);
  await db.collection('messages').insertMany([message(MESSAGE_FRAUD, 'fraud'), message(MESSAGE_AD, 'advertisement')]);
  await db.collection('user_feedback').insertMany([
    feedback(FEEDBACK.pending1, MESSAGE_AD, 'pending', at('2026-12-08T14:05:00Z')),
    feedback(FEEDBACK.pending2, MESSAGE_FRAUD, 'pending', at('2026-12-08T15:00:00Z'), { isCorrect: true, suggestedLabel: null, note: null }),
    // {userId, messageId} is unique: the other users' feedback on the same message.
    feedback(FEEDBACK.approved, MESSAGE_AD, 'approved', at('2026-12-01T10:00:00Z'), { userId: oid(2) }),
    feedback(FEEDBACK.rejected, MESSAGE_AD, 'rejected', at('2026-12-02T10:00:00Z'), { userId: oid(4) }),
  ]);
  await db.collection('settings').insertMany([
    { _id: 'risk.mediumThreshold', value: 40, description: 'medium', updatedBy: null, updatedAt: at('2026-12-01T00:00:00Z') },
    { _id: 'risk.highThreshold', value: 70, description: 'high', updatedBy: null, updatedAt: at('2026-12-01T00:00:00Z') },
  ]);
}

// Settings races (K4-09, #150): the first request stops for a while right
// after reading the pair, and the second one starts meanwhile. Without
// serialization both are checked against the same old values.
const pause = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

/** A db whose first read of the two thresholds waits `ms` after reading. */
function slowFirstRead(db, ms) {
  let first = true;
  return {
    collection(name) {
      const target = db.collection(name);
      if (name !== 'settings') return target;
      return new Proxy(target, {
        get(collection, prop) {
          if (prop === 'find') {
            return (...args) => {
              const cursor = collection.find(...args);
              if (!first) return cursor;
              first = false;
              return {
                async toArray() {
                  const rows = await cursor.toArray();
                  await pause(ms);
                  return rows;
                },
              };
            };
          }
          const value = collection[prop];
          return typeof value === 'function' ? value.bind(collection) : value;
        },
      });
    },
  };
}

/**
 * A db that calls `hook(key, value)` before each write of a threshold value,
 * and `hook(THRESHOLDS_LOCK)` before each later write of the lease document
 * (not its acquisition). A hook that waits is a gateway that was paused there;
 * a hook that throws is a failed write.
 */
function interceptWrites(db, hook) {
  return {
    collection(name) {
      const target = db.collection(name);
      if (name !== 'settings') return target;
      return new Proxy(target, {
        get(collection, prop) {
          if (prop === 'updateOne') {
            return async (filter, update, options) => {
              const value = update.$set?.value;
              if (filter._id === THRESHOLDS_LOCK) {
                if (!options?.upsert) await hook(THRESHOLDS_LOCK);
              } else if (value !== undefined) await hook(filter._id, value);
              return collection.updateOne(filter, update, options);
            };
          }
          const member = collection[prop];
          return typeof member === 'function' ? member.bind(collection) : member;
        },
      });
    },
  };
}

const settled = async (promise) => {
  try {
    return { ok: true, value: await promise };
  } catch (err) {
    return { ok: false, status: err.status, code: err.code };
  }
};

describe('education and admin endpoints on MongoDB', { skip: !TEST_MONGO_URI && 'TEST_MONGO_URI is not set' }, () => {
  let database;
  let db;
  let app;
  let errors;

  before(async () => {
    database = await openTestDatabase();
    db = database.db;
  });

  beforeEach(async () => {
    await Promise.all(
      ['education_contents', 'messages', 'user_feedback', 'settings', 'audit_logs'].map((name) => db.collection(name).deleteMany({})),
    );
    await seed(db);
    ({ app, errors } = validatedApp({
      store: createMongoStore(db),
      education: createEducationService(db),
      admin: createAdminService(db),
    }));
  });

  after(async () => {
    await database?.close();
  });

  async function call(method, path, { role = 'admin', body, headers = bearer(role) } = {}) {
    errors.length = 0;
    let req = request(app)[method](`/api/v1${path}`).set(headers);
    if (body !== undefined) req = req.send(body);
    const res = await req;
    assert.deepEqual(errors, [], 'response schema violations');
    return res;
  }

  const auditLogs = () => db.collection('audit_logs').find({}, { projection: { _id: 0 } }).sort({ at: 1, _id: 1 }).toArray();

  // ------------------------------------------------------------ education

  test('GET /education-contents lists published contents, newest first, without body', async () => {
    const res = await call('get', '/education-contents', { role: 'user' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      items: [
        { slug: 'kargo-ucreti', title: 'Başlık kargo-ucreti', summary: 'Özet kargo-ucreti', categorySlug: 'fake-delivery', tags: ['banka'], publishedAt: '2026-11-28T08:00:00.000Z' },
        { slug: 'sifre-isteyen-mesajlar', title: 'Başlık sifre-isteyen-mesajlar', summary: 'Özet sifre-isteyen-mesajlar', categorySlug: 'credential-request', tags: ['banka'], publishedAt: '2026-11-25T08:00:00.000Z' },
      ],
      page: 1,
      limit: 20,
      total: 2,
    });
  });

  test('GET /education-contents filters by category and pages', async () => {
    const one = await call('get', '/education-contents?category=credential-request', { role: 'user' });
    assert.deepEqual(one.body.items.map((item) => item.slug), ['sifre-isteyen-mesajlar']);
    assert.equal(one.body.total, 1);
    const second = await call('get', '/education-contents?page=2&limit=1', { role: 'admin' });
    assert.deepEqual([second.body.items.map((item) => item.slug), second.body.total], [['sifre-isteyen-mesajlar'], 2]);
    assert.equal((await call('get', '/education-contents?limit=0', { role: 'user' })).status, 400);
  });

  test('GET /education-contents/:slug answers the full content, 404 for a draft or an unknown slug', async () => {
    const res = await call('get', '/education-contents/sifre-isteyen-mesajlar', { role: 'user' });
    assert.equal(res.status, 200);
    assert.equal(res.body.body, '## sifre-isteyen-mesajlar\nMetin');
    assert.equal(res.body.updatedAt, '2026-11-25T08:00:00.000Z');
    for (const slug of ['taslak-icerik', 'yok-boyle-bir-sey']) {
      const missing = await call('get', `/education-contents/${slug}`, { role: 'user' });
      assert.equal(missing.status, 404, slug);
      assert.equal(missing.body.code, 'NOT_FOUND');
    }
    assert.equal((await call('get', '/education-contents', { headers: {} })).status, 401);
  });

  // ------------------------------------------------------------ admin feedback

  test('GET /admin/feedback?status=pending lists the queue oldest first with the model label', async () => {
    const res = await call('get', '/admin/feedback?status=pending');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 2);
    assert.deepEqual(res.body.items[0], {
      id: FEEDBACK.pending1.toHexString(),
      messageId: MESSAGE_AD.toHexString(),
      messageText: 'Bu hafta sonu tüm ürünlerde %40 indirim!',
      modelLabel: 'advertisement',
      isCorrect: false,
      suggestedLabel: 'normal',
      note: 'Reklam değil.',
      status: 'pending',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-12-08T14:05:00.000Z',
    });
    assert.equal(res.body.items[1].modelLabel, 'fraud');
    const all = await call('get', '/admin/feedback?limit=2&page=2');
    assert.deepEqual([all.body.total, all.body.items.map((item) => item.status)], [4, ['pending', 'pending']]);
    assert.equal((await call('get', '/admin/feedback?status=unknown')).status, 400);
  });

  test('PATCH /admin/feedback/:id approves a pending feedback and leaves one audit_logs entry', async () => {
    const id = FEEDBACK.pending1.toHexString();
    const res = await call('patch', `/admin/feedback/${id}`, { body: { status: 'approved' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'approved');
    assert.equal(res.body.reviewedBy, ADMIN_ID);
    assert.equal(res.body.modelLabel, 'advertisement');

    const stored = await db.collection('user_feedback').findOne({ _id: FEEDBACK.pending1 });
    assert.equal(stored.status, 'approved');
    assert.deepEqual(stored.reviewedBy, new ObjectId(ADMIN_ID));
    assert.ok(stored.reviewedAt instanceof Date);
    assert.equal(stored.usedInModelVersion, null, 'usedInModelVersion is left to ml_service');

    const logs = await auditLogs();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, 'admin.feedback.review');
    assert.deepEqual(logs[0].actorId, new ObjectId(ADMIN_ID));
    assert.equal(logs[0].actorRole, 'admin');
    assert.deepEqual(logs[0].resource, { type: 'user_feedback', id });
    assert.deepEqual(logs[0].details.before, { status: 'pending' });
    assert.equal(logs[0].details.after.status, 'approved');
    assert.match(logs[0].requestId, UUID_PATTERN);
    assert.equal(logs[0].requestId, res.headers['x-request-id']);
  });

  test('ml_service can read an approved feedback and write usedInModelVersion afterwards', async () => {
    await call('patch', `/admin/feedback/${FEEDBACK.pending2.toHexString()}`, { body: { status: 'approved' } });
    // What the retraining job of ml-service does (Kişi 1): read approved, unused feedback, then mark it.
    const approved = await db.collection('user_feedback').find({ status: 'approved', usedInModelVersion: null }).toArray();
    assert.ok(approved.some((doc) => doc._id.equals(FEEDBACK.pending2)));
    const { modifiedCount } = await db.collection('user_feedback').updateOne(
      { _id: FEEDBACK.pending2, status: 'approved' },
      { $set: { usedInModelVersion: 'v1.1' } },
    );
    assert.equal(modifiedCount, 1);
    const listed = await call('get', '/admin/feedback?status=approved');
    assert.ok(listed.body.items.some((item) => item.id === FEEDBACK.pending2.toHexString()));
  });

  test('PATCH /admin/feedback/:id answers 409 for a decided feedback, 404 for an unknown one, nothing written', async () => {
    const decided = await call('patch', `/admin/feedback/${FEEDBACK.rejected.toHexString()}`, { body: { status: 'approved' } });
    assert.equal(decided.status, 409);
    assert.equal(decided.body.code, 'FEEDBACK_ALREADY_REVIEWED');
    assert.deepEqual(decided.body.details, { feedbackId: FEEDBACK.rejected.toHexString(), status: 'rejected' });

    const id = FEEDBACK.pending1.toHexString();
    assert.equal((await call('patch', `/admin/feedback/${id}`, { body: { status: 'rejected' } })).status, 200);
    const second = await call('patch', `/admin/feedback/${id}`, { body: { status: 'approved' } });
    assert.equal(second.status, 409);
    assert.equal((await db.collection('user_feedback').findOne({ _id: FEEDBACK.pending1 })).status, 'rejected');

    const unknown = await call('patch', `/admin/feedback/${oid(999).toHexString()}`, { body: { status: 'approved' } });
    assert.equal(unknown.status, 404);
    assert.equal((await auditLogs()).length, 1, 'only the one successful review is audited');
  });

  test('two concurrent reviews of the same feedback: one 200, one 409', async () => {
    const id = FEEDBACK.pending1.toHexString();
    const [a, b] = await Promise.all([
      call('patch', `/admin/feedback/${id}`, { body: { status: 'approved' } }),
      call('patch', `/admin/feedback/${id}`, { body: { status: 'rejected' } }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal((await auditLogs()).length, 1);
  });

  test('PATCH /admin/feedback/:id rejects bad bodies, $ keys and non-admin callers before the database', async () => {
    const path = `/admin/feedback/${FEEDBACK.pending1.toHexString()}`;
    for (const body of [{ status: 'pending' }, {}, { status: 'approved', $set: { status: 'approved' } }, { status: 'approved', usedInModelVersion: 'v9' }]) {
      const res = await call('patch', path, { body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.code, 'VALIDATION_ERROR');
    }
    assert.equal((await call('patch', '/admin/feedback/not-an-id', { body: { status: 'approved' } })).status, 400);
    assert.equal((await call('patch', path, { headers: {}, body: { status: 'approved' } })).status, 401);
    assert.equal((await call('patch', path, { role: 'user', body: { status: 'approved' } })).status, 403);
    assert.equal((await db.collection('user_feedback').findOne({ _id: FEEDBACK.pending1 })).status, 'pending');
    assert.equal((await auditLogs()).length, 0);
  });

  // ------------------------------------------------------------ admin settings

  test('GET /admin/settings answers the two thresholds from the settings collection', async () => {
    const res = await call('get', '/admin/settings');
    assert.deepEqual([res.status, res.body], [200, { 'risk.mediumThreshold': 40, 'risk.highThreshold': 70 }]);
    assert.equal((await call('get', '/admin/settings', { role: 'user' })).status, 403);
  });

  test('PUT /admin/settings writes the changed keys and one audit_logs entry per changed key', async () => {
    const res = await call('put', '/admin/settings', { body: { 'risk.mediumThreshold': 45, 'risk.highThreshold': 75 } });
    assert.deepEqual([res.status, res.body], [200, { 'risk.mediumThreshold': 45, 'risk.highThreshold': 75 }]);
    const stored = await db.collection('settings').find({ _id: { $ne: THRESHOLDS_LOCK } }).sort({ _id: 1 }).toArray();
    assert.deepEqual(stored.map(({ _id, value }) => [_id, value]), [['risk.highThreshold', 75], ['risk.mediumThreshold', 45]]);
    for (const doc of stored) assert.deepEqual(doc.updatedBy, new ObjectId(ADMIN_ID));

    const logs = await auditLogs();
    assert.deepEqual(
      logs.map(({ action, resource, details }) => [action, resource.id, details]),
      [
        ['admin.settings.update', 'risk.mediumThreshold', { before: 40, after: 45 }],
        ['admin.settings.update', 'risk.highThreshold', { before: 70, after: 75 }],
      ],
    );

    // One key only, and an unchanged value: one entry, for the changed key.
    await call('put', '/admin/settings', { body: { 'risk.mediumThreshold': 45, 'risk.highThreshold': 80 } });
    assert.equal((await auditLogs()).length, 3);
    assert.deepEqual((await call('get', '/admin/settings')).body, { 'risk.mediumThreshold': 45, 'risk.highThreshold': 80 });
  });

  test('PUT /admin/settings checks 0 < medium < high <= 100 against the stored value, unknown keys are 400', async () => {
    const cases = [
      { 'risk.mediumThreshold': 70 }, // equal to the stored high (70)
      { 'risk.highThreshold': 40 }, // equal to the stored medium (40)
      { 'risk.mediumThreshold': 80, 'risk.highThreshold': 60 },
      { 'risk.mediumThreshold': 0 },
      { 'risk.highThreshold': 101 },
      { 'risk.mediumThreshold': 45.5 },
      { 'risk.lowThreshold': 10 },
      { $set: { 'risk.mediumThreshold': 1 } },
    ];
    for (const body of cases) {
      const res = await call('put', '/admin/settings', { body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.code, 'VALIDATION_ERROR');
    }
    assert.deepEqual((await call('get', '/admin/settings')).body, { 'risk.mediumThreshold': 40, 'risk.highThreshold': 70 });
    assert.equal((await auditLogs()).length, 0);
    assert.equal((await call('put', '/admin/settings', { headers: {}, body: { 'risk.mediumThreshold': 45 } })).status, 401);
    assert.equal((await call('put', '/admin/settings', { role: 'user', body: { 'risk.mediumThreshold': 45 } })).status, 403);
  });

  test('PUT /admin/settings reaches the risk level of the classifier catalog within 60 s', async () => {
    const { createClassifierCatalog, computeRiskLevel } = await import('../../src/lib/classifierCatalog.js');
    let clock = 0;
    const catalog = createClassifierCatalog({ db, logger: { warn() {} }, now: () => clock });
    try {
      assert.equal(computeRiskLevel(72, await catalog.thresholds()), 'high');
      await call('put', '/admin/settings', { body: { 'risk.highThreshold': 75 } });
      clock = 59_000;
      assert.equal(computeRiskLevel(72, await catalog.thresholds()), 'high', 'still cached');
      clock = 60_001;
      assert.equal(computeRiskLevel(72, await catalog.thresholds()), 'medium', 'new threshold after 60 s');
    } finally {
      catalog.close();
    }
  });

  async function resetSettings() {
    await db.collection('settings').deleteMany({});
    await db.collection('settings').insertMany([
      { _id: 'risk.mediumThreshold', value: 40, updatedBy: null, updatedAt: at('2026-12-01T00:00:00Z') },
      { _id: 'risk.highThreshold', value: 70, updatedBy: null, updatedAt: at('2026-12-01T00:00:00Z') },
    ]);
  }

  async function storedPair() {
    const rows = await db.collection('settings').find({}, { projection: { value: 1 } }).toArray();
    const values = Object.fromEntries(rows.map(({ _id, value }) => [_id, value]));
    return [values['risk.mediumThreshold'], values['risk.highThreshold']];
  }

  /** Starts `first` (slow after its read), then `second` a little later. */
  async function race(first, second) {
    const one = settled(createAdminService(slowFirstRead(db, 150)).updateSettings(first, { actorId: ADMIN_ID }));
    await pause(30);
    const two = settled(createAdminService(db).updateSettings(second, { actorId: ADMIN_ID }));
    return Promise.all([one, two]);
  }

  test('PUT /admin/settings: medium 65 and high 50 at the same time never store 65 >= 50 (#150)', async () => {
    await resetSettings();
    const [a, b] = await race({ 'risk.mediumThreshold': 65 }, { 'risk.highThreshold': 50 });
    assert.ok(a.ok, 'the first request is stored');
    assert.deepEqual([b.ok, b.status, b.code], [false, 400, 'VALIDATION_ERROR'], 'the second one is checked against 65');
    assert.deepEqual(await storedPair(), [65, 70]);

    // Same race, the other way round.
    await resetSettings();
    const [c, d] = await race({ 'risk.highThreshold': 50 }, { 'risk.mediumThreshold': 65 });
    assert.ok(c.ok);
    assert.deepEqual([d.ok, d.status], [false, 400]);
    assert.deepEqual(await storedPair(), [40, 50]);
  });

  test('PUT /admin/settings: a two-key change and a concurrent one never leave half of it (#150)', async () => {
    await resetSettings();
    const [both, single] = await race({ 'risk.mediumThreshold': 68, 'risk.highThreshold': 90 }, { 'risk.highThreshold': 66 });
    assert.ok(both.ok);
    assert.deepEqual([single.ok, single.status], [false, 400], '66 is checked against the stored medium 68');
    assert.deepEqual(await storedPair(), [68, 90]);

    await resetSettings();
    const [first, second] = await race({ 'risk.highThreshold': 66 }, { 'risk.mediumThreshold': 68, 'risk.highThreshold': 90 });
    assert.ok(first.ok && second.ok, 'valid one after the other');
    assert.deepEqual(await storedPair(), [68, 90]);
  });

  // The lease owner is paused for longer than its lease (event loop, network),
  // another admin takes the expired lease and finishes, then the old owner
  // goes on. None of its late writes may reach the settings (#150).
  const MEDIUM = 'risk.mediumThreshold';
  const HIGH = 'risk.highThreshold';

  /** Another gateway whose clock is past the paused owner's lease. */
  const takeOver = (patch) =>
    createAdminService(db, { now: () => new Date(Date.now() + 6_000) }).updateSettings(patch, { actorId: ADMIN_ID });

  test('PUT /admin/settings: an owner whose lease ran out cannot write its threshold (#150)', async () => {
    for (const [late, other, stored] of [
      [{ [MEDIUM]: 65 }, { [HIGH]: 50 }, [40, 50]],
      [{ [HIGH]: 50 }, { [MEDIUM]: 65 }, [65, 70]],
    ]) {
      await resetSettings();
      let paused = false;
      const slow = interceptWrites(db, async (key) => {
        if (paused || key === THRESHOLDS_LOCK) return;
        paused = true;
        await takeOver(other);
      });
      const result = await settled(createAdminService(slow).updateSettings(late, { actorId: ADMIN_ID }));
      assert.ok(paused);
      assert.deepEqual(await storedPair(), stored, 'only the new owner is stored');
      assert.deepEqual([result.ok, result.status], [false, 503]);
    }
  });

  test('PUT /admin/settings: a two-key change paused between its writes is undone by the next owner (#150)', async () => {
    await resetSettings();
    let writes = 0;
    const slow = interceptWrites(db, async (key) => {
      if (key === THRESHOLDS_LOCK) return;
      writes += 1;
      if (writes === 2) {
        assert.deepEqual(await storedPair(), [40, 90], 'half of the change is stored');
        const { changes } = await takeOver({ [HIGH]: 60 });
        assert.deepEqual(changes, [{ key: HIGH, before: 70, after: 60 }], 'the half change is not the base');
      }
    });
    const result = await settled(createAdminService(slow).updateSettings({ [MEDIUM]: 68, [HIGH]: 90 }, { actorId: ADMIN_ID }));
    assert.deepEqual(await storedPair(), [40, 60]);
    assert.deepEqual([result.ok, result.status], [false, 503]);
  });

  test('PUT /admin/settings: a late rollback cannot overwrite the next owner (#150)', async () => {
    await resetSettings();
    let rollback = false;
    const failing = interceptWrites(db, async (key, value) => {
      if (key === MEDIUM && value === 68) throw new Error('write failed');
      if (key === HIGH && value === 70 && !rollback) {
        rollback = true;
        await takeOver({ [MEDIUM]: 80, [HIGH]: 95 });
      }
    });
    const result = await settled(createAdminService(failing).updateSettings({ [MEDIUM]: 68, [HIGH]: 90 }, { actorId: ADMIN_ID }));
    assert.ok(rollback, 'the rollback was paused');
    assert.equal(result.ok, false);
    assert.deepEqual(await storedPair(), [80, 95]);
  });

  test('PUT /admin/settings: a failed second write puts the first one back, and frees the lease (#150)', async () => {
    await resetSettings();
    const before = await db.collection('settings').findOne({ _id: HIGH });
    const failing = interceptWrites(db, async (key, value) => {
      if (key === MEDIUM && value === 68) throw new Error('write failed');
    });
    const result = await settled(createAdminService(failing).updateSettings({ [MEDIUM]: 68, [HIGH]: 90 }, { actorId: ADMIN_ID }));
    assert.equal(result.ok, false);
    assert.deepEqual(await storedPair(), [40, 70]);
    const after = await db.collection('settings').findOne({ _id: HIGH });
    assert.deepEqual([after.updatedBy, after.updatedAt], [before.updatedBy, before.updatedAt], 'as if it was never written');
    await createAdminService(db).updateSettings({ [MEDIUM]: 45 }, { actorId: ADMIN_ID });
    assert.deepEqual(await storedPair(), [45, 70]);
  });

  test('PUT /admin/settings: an owner paused before its commit answers 503 and is not audited (#150)', async () => {
    await resetSettings();
    let written = false;
    let paused = false;
    const slow = interceptWrites(db, async (key) => {
      if (key !== THRESHOLDS_LOCK) {
        written = true;
      } else if (written && !paused) {
        paused = true;
        const { changes } = await takeOver({ [HIGH]: 50 });
        assert.deepEqual(changes, [{ key: HIGH, before: 70, after: 50 }]);
      }
    });
    const { app: slowApp } = validatedApp({ store: createMongoStore(db), admin: createAdminService(slow) });
    const res = await request(slowApp).put('/api/v1/admin/settings').set(bearer('admin')).send({ [MEDIUM]: 65 });
    assert.ok(paused);
    assert.deepEqual([res.status, res.body.code], [503, 'SERVICE_UNAVAILABLE']);
    assert.deepEqual(await storedPair(), [40, 50], 'the uncommitted 65 is undone');
    assert.equal((await auditLogs()).length, 0);
  });

  test('PUT /admin/settings: the rollback after a lost commit answer can also be taken over (#150)', async () => {
    await resetSettings();
    let step = 'write';
    let half;
    let next;
    const slow = interceptWrites(db, async (key, value) => {
      if (key === MEDIUM && value === 68) step = 'commit';
      else if (key === THRESHOLDS_LOCK && step === 'commit') {
        // The commit reaches MongoDB, but its answer is lost.
        step = 'rollback';
        await db.collection('settings').updateOne({ _id: key }, { $set: { 'value.undo': null, 'value.until': new Date(0) } });
        throw new Error('connection lost');
      } else if (key === HIGH && value === 70 && step === 'rollback') {
        step = 'done';
        // Checked below: the rollback swallows what is thrown here.
        half = await storedPair();
        next = await takeOver({ [HIGH]: 60 });
      }
    });
    const result = await settled(createAdminService(slow).updateSettings({ [MEDIUM]: 68, [HIGH]: 90 }, { actorId: ADMIN_ID }));
    assert.equal(step, 'done');
    assert.deepEqual(half, [40, 90], 'half of the rollback was stored');
    assert.deepEqual(next.changes, [{ key: HIGH, before: 70, after: 60 }]);
    assert.equal(result.ok, false);
    assert.deepEqual(await storedPair(), [40, 60]);
  });

  test('PUT /admin/settings: a lease left by a dead gateway runs out, and is released after each request', async () => {
    await resetSettings();
    const held = new Date('2026-12-14T10:00:05Z');
    await db.collection('settings').insertOne({
      _id: THRESHOLDS_LOCK, value: { owner: 'dead', until: held }, updatedBy: null, updatedAt: at('2026-12-14T10:00:00Z'),
    });
    const later = createAdminService(db, { now: () => new Date('2026-12-14T10:00:06Z') });
    const { settings } = await later.updateSettings({ 'risk.mediumThreshold': 45 }, { actorId: ADMIN_ID });
    assert.deepEqual(settings, { 'risk.mediumThreshold': 45, 'risk.highThreshold': 70 });
    const lock = await db.collection('settings').findOne({ _id: THRESHOLDS_LOCK });
    assert.equal(lock.value.until.getTime(), 0, 'released');
    // GET answers the two thresholds only, not the lease document.
    assert.deepEqual((await call('get', '/admin/settings')).body, { 'risk.mediumThreshold': 45, 'risk.highThreshold': 70 });
  });

  test('PUT /admin/settings: a failed request leaves no audit_logs entry', async () => {
    await resetSettings();
    const appWith = (database) => validatedApp({ store: createMongoStore(db), admin: createAdminService(database) }).app;
    const one = request(appWith(slowFirstRead(db, 150))).put('/api/v1/admin/settings').set(bearer('admin')).send({ 'risk.mediumThreshold': 65 }).then((res) => res); // sent now
    await pause(30);
    const two = request(appWith(db)).put('/api/v1/admin/settings').set(bearer('admin')).send({ 'risk.highThreshold': 50 }).then((res) => res);
    const [a, b] = await Promise.all([one, two]);
    assert.deepEqual([a.status, b.status], [200, 400]);
    assert.equal((await auditLogs()).length, 1, 'one entry, for the stored change');
  });
});
