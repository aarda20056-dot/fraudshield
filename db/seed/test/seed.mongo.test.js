// Gerçek MongoDB ile: seed.js ve check.js ayrı süreç olarak, geçici bir veritabanında.
// TEST_MONGO_URI yoksa atlanır (diğer paketlerle aynı kural):
//   TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w db/seed
'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const { MongoClient } = require('mongodb');
const { applyInitScript } = require('../../../packages/db-models/scripts/init-schema.js');
const { readPatternFile } = require('../lib/patterns.js');

const run = promisify(execFile);
const URI = process.env.TEST_MONGO_URI;
const DB_NAME = `fs_seed_test_${crypto.randomBytes(4).toString('hex')}`;

function uriFor(dbName) {
  const url = new URL(URI);
  url.pathname = `/${dbName}`;
  return url.toString();
}
const node = (script, args = []) => run(process.execPath, [path.join(__dirname, '..', script), ...args], {
  env: { ...process.env, SEED_MONGO_URI: uriFor(DB_NAME) }, maxBuffer: 10 * 1024 * 1024,
});

test('MongoDB ile seed', { skip: !URI && 'TEST_MONGO_URI verilmedi', timeout: 180_000 }, async (t) => {
  const client = new MongoClient(URI);
  await client.connect();
  const db = client.db(DB_NAME);
  await applyInitScript(db);
  t.after(async () => {
    await db.dropDatabase();
    await client.close();
  });
  // Kişi 1'in koleksiyonlarında önceden kayıt var: seed bunlara dokunmamalı.
  await db.collection('training_samples').insertOne({ text: 'deneme', label: 'normal', source: 'synthetic', split: 'train', datasetVersion: 't', textHash: 'f'.repeat(64) });
  await db.collection('model_versions').insertOne({ version: 'test-1', algorithm: 'x', datasetVersion: 't', metrics: { macroF1: 0.5 }, isActive: true, trainedAt: new Date() });

  await t.test('--reference-only iki kez: aynı sayılar, demo hesapları var', async () => {
    for (let round = 0; round < 2; round += 1) {
      await node('seed.js', ['--reference-only', '--quiet']);
      const counts = {};
      for (const name of ['roles', 'settings', 'scam_patterns', 'notification_templates', 'blacklisted_domains', 'users', 'messages']) {
        counts[name] = await db.collection(name).countDocuments({});
      }
      // scam_patterns: Kişi 1'in dosyasındaki kayıt sayısı (dosya büyüdükçe sabit sayı eskimesin).
      assert.deepEqual(counts, { roles: 2, settings: 2, scam_patterns: readPatternFile().length, notification_templates: 6, blacklisted_domains: 15, users: 3, messages: 0 });
    }
    assert.equal((await db.collection('scam_categories').countDocuments({})) > 20, true);
    const admin = await db.collection('users').findOne({ email: 'demo.admin@example.com' });
    assert.equal(admin.role, 'admin');
  });

  await t.test('--reset --small: hatasız, denetim 0 uyumsuzluk, Kişi 1 koleksiyonları aynı', async () => {
    await node('seed.js', ['--reset', '--small', '--quiet']);
    assert.equal(await db.collection('messages').countDocuments({}), 5_000);
    assert.equal(await db.collection('training_samples').countDocuments({}), 1);
    assert.equal(await db.collection('model_versions').countDocuments({}), 1);
    const analysis = await db.collection('analysis_results').findOne({});
    assert.equal(analysis.modelVersion, 'test-1', 'etkin model sürümü kullanılır');
    const { stdout } = await node('check.js');
    assert.match(stdout, /SONUÇ: 0 yetim, 0 uyumsuzluk/);
  });

  await t.test('veri varken --reset olmadan hacim yazmaz', async () => {
    await assert.rejects(node('seed.js', ['--small', '--quiet']), /--reset/);
    assert.equal(await db.collection('messages').countDocuments({}), 5_000);
  });
});
