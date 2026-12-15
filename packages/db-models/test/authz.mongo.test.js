// K4-11 (#47): db/init/03-roles.js'teki rollerin MongoDB'de gerçekten uygulandığını sınar.
//   TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w packages/db-models
// Geçici bir veritabanı açar (fs_authz_test_<rastgele>), init betiğinin koleksiyonlarını kurar, 03-roles.js'in
// rollerini ve maskeli görünümünü bu veritabanına uygular, altı servis kullanıcısını açar ve her biriyle
// bağlanır. Sonunda kullanıcıları, rolleri ve veritabanını siler. Asıl fraudshield veritabanına dokunmaz.
//
// Bir işlemin "yetkili" sayılması: hata yok ya da hata kodu 13 (Unauthorized) değil. Denemeler zararsızdır:
// hiçbir belgeyle eşleşmeyen süzgeç ya da doğrulayıcının reddedeceği belge; yetki denetimi her zaman
// doğrulamadan önce yapılır.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { mongoose, recordAnalysisStats } = require('../index.js');
const { applyInitScript } = require('../scripts/init-schema.js');
const { ROLE_PRIVILEGES, USER_ROLES, MASKED_USERS_VIEW, buildRoles } = require('../../../db/init/03-roles.js');
const { SCHEMAS, TIMESERIES } = require('../../../db/init/01-collections.js');

const URI = process.env.TEST_MONGO_URI;
const DB_NAME = `fs_authz_test_${crypto.randomBytes(4).toString('hex')}`;
const UNAUTHORIZED = 13;
const ACTIONS = ['find', 'insert', 'update', 'remove'];
const PROBE_ID = '__authz_probe__';
const NAMESPACES = [...Object.keys(SCHEMAS), ...Object.keys(TIMESERIES), MASKED_USERS_VIEW.name];

/** Kullanıcının o koleksiyonda o işlemi yapıp yapamadığı (13 dışındaki hatalar yetkili sayılır). */
async function allowed(db, collection, action) {
  const c = db.collection(collection);
  const probe = {
    find: () => c.findOne({ _id: PROBE_ID }),
    insert: () => c.insertOne({ _authzProbe: true }),
    update: () => c.updateOne({ _id: PROBE_ID }, { $set: { _authzProbe: true } }),
    remove: () => c.deleteMany({ _id: PROBE_ID }),
  }[action];
  try {
    await probe();
    return true;
  } catch (err) {
    if (err?.code === UNAUTHORIZED) return false;
    return true;
  }
}

/** Rol tanımına göre beklenen sonuç. */
const expected = (user, collection, action) =>
  (ROLE_PRIVILEGES[USER_ROLES[user]][collection] ?? []).includes(action);

test('MongoDB rolleri (03-roles.js)', { skip: !URI && 'TEST_MONGO_URI verilmedi', timeout: 120_000 }, async (t) => {
  const { MongoClient } = mongoose.mongo;
  const root = new MongoClient(URI, { appName: 'db-models-authz-test' });
  await root.connect();
  const admin = root.db(DB_NAME);
  const clients = {};
  const dbs = {};
  // Kurulum yarıda hata verse de bağlantılar kapansın ve geçici kullanıcı, rol ve veritabanı silinsin.
  t.after(async () => {
    await Promise.all(Object.values(clients).map((c) => c.close()));
    // dropDatabase kullanıcıları ve rolleri silmez; önce onlar.
    await admin.command({ dropAllUsersFromDatabase: 1 }).catch(() => {});
    await admin.command({ dropAllRolesFromDatabase: 1 }).catch(() => {});
    await admin.dropDatabase().catch(() => {});
    await root.close();
  });

  await applyInitScript(admin);
  await admin.createCollection(MASKED_USERS_VIEW.name, {
    viewOn: MASKED_USERS_VIEW.viewOn, pipeline: MASKED_USERS_VIEW.pipeline,
  });
  for (const r of buildRoles(DB_NAME)) {
    await admin.command({ createRole: r.role, privileges: r.privileges, roles: r.roles });
  }

  for (const [user, role] of Object.entries(USER_ROLES)) {
    const pwd = crypto.randomBytes(18).toString('base64url');
    await admin.command({ createUser: user, pwd, roles: [{ role, db: DB_NAME }] });
    const url = new URL(URI);
    url.username = user;
    url.password = pwd;
    url.pathname = `/${DB_NAME}`;
    url.searchParams.set('authSource', DB_NAME);
    clients[user] = new MongoClient(url.toString(), { appName: `authz-${user}` });
    await clients[user].connect();
    dbs[user] = clients[user].db(DB_NAME);
  }

  await t.test('her kullanıcının tek rolü var, yerleşik readWrite/read yok', async () => {
    const { users } = await admin.command({ usersInfo: 1 });
    assert.equal(users.length, 6);
    for (const u of users) {
      assert.deepEqual(u.roles.map((r) => r.role), [USER_ROLES[u.user]], u.user);
      assert.ok(!u.roles.some((r) => ['readWrite', 'read', 'dbOwner', 'dbAdmin'].includes(r.role)), u.user);
    }
  });

  await t.test(`matris: 6 kullanıcı × ${NAMESPACES.length} ad alanı × 4 işlem = rol tanımı`, async () => {
    const diffs = [];
    for (const user of Object.keys(USER_ROLES)) {
      for (const collection of NAMESPACES) {
        for (const action of ACTIONS) {
          const got = await allowed(dbs[user], collection, action);
          const want = expected(user, collection, action);
          if (got !== want) diffs.push(`${user} ${collection}.${action}: beklenen ${want}, gerçek ${got}`);
        }
      }
    }
    assert.deepEqual(diffs, []);
  });

  // Kartın (#47) adını verdiği senaryolar: en az 8 red, en az 6 izin.
  const denied = [
    ['gateway_rw', 'notifications', 'update'], // readAt'i yalnız notification servisi yazar
    ['gateway_rw', 'audit_logs', 'find'], // audit_logs'u yalnız admin okur
    ['gateway_rw', 'audit_logs', 'remove'],
    ['gateway_rw', 'institution_complaints', 'find'], // kuruma yalnız SOAP ile
    ['gateway_rw', 'training_samples', 'find'],
    ['gateway_rw', 'link_checks', 'find'],
    ['complaint_soap_rw', 'users', 'find'],
    ['complaint_soap_rw', 'complaints', 'find'],
    ['ml_service', 'messages', 'find'],
    ['ml_service', 'user_feedback', 'insert'],
    ['analyst_ro', 'daily_stats', 'insert'],
    ['analyst_ro', 'users', 'find'], // maskesiz kullanıcılar yerine v_users_masked
    ['link_check_rw', 'messages', 'find'],
    ['notification_rw', 'notification_templates', 'insert'], // şablonları seed (admin) yazar
  ];
  for (const [user, collection, action] of denied) {
    await t.test(`red: ${user} → ${collection}.${action} (kod 13)`, async () => {
      assert.equal(await allowed(dbs[user], collection, action), false);
    });
  }

  const permitted = [
    ['notification_rw', 'notifications', 'update'],
    ['gateway_rw', 'audit_logs', 'insert'],
    ['gateway_rw', 'sessions', 'remove'], // POST /auth/logout
    ['gateway_rw', 'family_groups', 'update'], // DELETE /family-groups/:id/members/:userId → $pull
    ['complaint_soap_rw', 'institution_complaints', 'insert'],
    ['ml_service', 'user_feedback', 'update'], // usedInModelVersion
    ['analyst_ro', MASKED_USERS_VIEW.name, 'find'],
    ['link_check_rw', 'blacklisted_domains', 'update'],
  ];
  for (const [user, collection, action] of permitted) {
    await t.test(`izin: ${user} → ${collection}.${action}`, async () => {
      assert.equal(await allowed(dbs[user], collection, action), true);
    });
  }

  await t.test('gateway_rw ile recordAnalysisStats(): daily_stats upsert + risk_events (time-series) insert', async () => {
    const at = new Date('2026-12-14T10:00:00Z');
    const { day } = await recordAnalysisStats(
      { label: 'fraud', riskLevel: 'high', riskScore: 91, channel: 'sms', category: 'credential-request', at },
      { db: dbs.gateway_rw },
    );
    assert.equal((await admin.collection('daily_stats').findOne({ _id: day })).totals.count, 1);
    assert.equal(await admin.collection('risk_events').countDocuments({ ts: at }), 1);
    assert.equal(await dbs.gateway_rw.collection('risk_events').countDocuments({ ts: at }), 1);
  });

  await t.test('analyst_ro: v_users_masked e-postayı maskeler, ad ve parola özeti yok', async () => {
    await admin.collection('users').insertOne({
      email: 'ayse.demo@example.com', passwordHash: `$2b$10$${'a'.repeat(53)}`, fullName: 'Ayşe Demir',
      role: 'user', preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
      createdAt: new Date(),
    });
    const row = await dbs.analyst_ro.collection(MASKED_USERS_VIEW.name).findOne({});
    assert.equal(row.emailMasked, 'a***@example.com');
    assert.equal(row.fullName, undefined);
    assert.equal(row.passwordHash, undefined);
    assert.equal(row.email, undefined);
    assert.equal(row.preferences.shareMessageText, false);
  });

  await t.test('servisler açılışta kendi indekslerini kurabilir (createIndexes)', async () => {
    await dbs.notification_rw.collection('notifications').createIndex({ dedupeKey: 1 }, { unique: true });
    await dbs.complaint_soap_rw.collection('institution_complaints').createIndex({ complaintNo: 1 }, { unique: true });
    await assert.rejects(
      dbs.gateway_rw.collection('messages').createIndex({ text: 1 }),
      (err) => err.code === UNAUTHORIZED,
    );
  });
});
