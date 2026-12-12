#!/usr/bin/env node
// K4-05 seed (#41). Depo kökünden:
//   npm run seed -- --reset              tam seed (50.000 mesaj), önce 22 koleksiyonu boşaltır
//   npm run seed -- --reset --small      onda bir hacim
//   npm run seed -- --reference-only     yalnız referans veri + demo hesapları (testler için)
// Bağlantı: SEED_MONGO_URI, yoksa .env'deki MONGO_ADMIN_PASSWORD ve MONGO_PORT ile
// mongodb://admin:…@localhost:<port>/fraudshield?authSource=admin. Ayrıntı: db/seed/README.md
'use strict';

const { existsSync } = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const { fakerTR: faker } = require('@faker-js/faker');
const { compilePatterns } = require('./lib/patterns.js');
const R = require('./lib/reference.js');
const { generateVolume } = require('./lib/volume.js');

// Seed'in yazdığı 22 koleksiyon. training_samples ve model_versions'a yalnız Kişi 1 yazar.
const SEEDED = [
  'users', 'roles', 'family_groups', 'devices', 'sessions', 'messages', 'analysis_results', 'link_checks',
  'scam_categories', 'scam_patterns', 'reported_numbers', 'blacklisted_domains', 'complaints',
  'institution_complaints', 'notifications', 'notification_templates', 'user_feedback', 'daily_stats',
  'audit_logs', 'education_contents', 'settings', 'risk_events',
];
const UNTOUCHED = ['training_samples', 'model_versions'];
const BATCH = 5_000;
const FAKER_SEED = 42;
const FALLBACK_MODEL_VERSION = 'stub-0.1'; // ml-service kural tabanlı modelin sürümü (rule_based.py)

/** SEED_MONGO_URI, yoksa .env'deki admin parolasıyla localhost. Kimlik bilgisi dizeye yazılmaz. */
function createClient(appName) {
  if (process.env.SEED_MONGO_URI) return new MongoClient(process.env.SEED_MONGO_URI, { appName });
  const envFile = path.join(R.REPO, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (!process.env.MONGO_ADMIN_PASSWORD) throw new Error('SEED_MONGO_URI ya da .env içinde MONGO_ADMIN_PASSWORD gerekli');
  return new MongoClient(`mongodb://localhost:${process.env.MONGO_PORT || 27017}/fraudshield`, {
    appName, authSource: 'admin', auth: { username: 'admin', password: process.env.MONGO_ADMIN_PASSWORD },
  });
}

async function countAll(db, names) {
  const out = {};
  for (const name of names) out[name] = await db.collection(name).countDocuments({});
  return out;
}

/** insertMany, 5.000'lik partiler, ordered:false. Doğrulayıcı hatasında ilk hatanın ayrıntısını gösterir. */
async function insertAll(db, name, docs) {
  for (let i = 0; i < docs.length; i += BATCH) {
    try {
      await db.collection(name).insertMany(docs.slice(i, i + BATCH), { ordered: false });
    } catch (error) {
      const first = error.writeErrors?.[0];
      const detail = first?.err?.errInfo ?? first?.errInfo ?? first?.errmsg;
      throw new Error(`${name}: ${error.message}\n${JSON.stringify(detail, null, 1)?.slice(0, 2000)}`, { cause: error });
    }
  }
}

async function seedReference(db, now, log) {
  // roles: docs/api-conventions.md §4 ile birebir (gateway/test/roles.test.js, #82).
  const table = R.readPermissionTable();
  for (const name of ['user', 'admin']) {
    await db.collection('roles').updateOne(
      { name },
      { $set: { permissions: table[name] }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
  }
  log(`roles: user ${table.user.length}, admin ${table.admin.length} izin (api-conventions §4)`);

  // settings: var olan değeri ezmez (admin değiştirdiyse kalır); --reset ile 40/70'e döner.
  for (const { _id, value, description } of R.SETTINGS) {
    await db.collection('settings').updateOne(
      { _id },
      { $set: { description }, $setOnInsert: { value, updatedBy: null, updatedAt: now } },
      { upsert: true },
    );
  }

  // scam_categories: kökten yaprağa; parentId bir önceki upsert'ün _id'si.
  const categoryIds = new Map();
  for (const node of R.categoryNodes()) {
    const doc = await db.collection('scam_categories').findOneAndUpdate(
      { slug: node.slug },
      { $set: { name: node.name, parentId: node.parentSlug ? categoryIds.get(node.parentSlug) : null, ancestors: node.ancestors, level: node.level } },
      { upsert: true, returnDocument: 'after' },
    );
    categoryIds.set(node.slug, doc._id);
  }
  await db.collection('scam_categories').deleteMany({ slug: { $nin: [...categoryIds.keys()] } });
  log(`scam_categories: ${categoryIds.size} düğüm, 3 seviye`);

  // scam_patterns: Kişi 1'in dosyasından alanlar DEĞİŞTİRİLMEDEN (replaceOne belgeyi aynen yazar).
  const patterns = R.readPatternFile();
  const missingCategory = patterns.filter((p) => !categoryIds.has(p.categorySlug)).map((p) => p.code);
  if (missingCategory.length) throw new Error(`categorySlug'ı ağaçta olmayan kalıplar: ${missingCategory.join(', ')}`);
  for (const record of patterns) {
    await db.collection('scam_patterns').replaceOne({ code: record.code }, { ...record }, { upsert: true });
  }
  await db.collection('scam_patterns').deleteMany({ code: { $nin: patterns.map((p) => p.code) } });
  log(`scam_patterns: ${patterns.length} kalıp (services/ml-service/patterns/scam_patterns.json)`);

  const { source, templates } = R.readNotificationTemplates();
  for (const { eventType, channel, subject, body, variables } of templates) {
    await db.collection('notification_templates').updateOne(
      { eventType, channel },
      { $set: { subject, body, variables, updatedAt: now } },
      { upsert: true },
    );
  }
  log(`notification_templates: ${templates.length} şablon (${source})`);

  const contents = R.readEducationContents();
  for (const content of contents) {
    if (!categoryIds.has(content.categorySlug)) throw new Error(`education ${content.slug}: kategori yok (${content.categorySlug})`);
    await db.collection('education_contents').updateOne(
      { slug: content.slug },
      { $set: { ...content, updatedAt: now }, $setOnInsert: { publishedAt: now } },
      { upsert: true },
    );
  }
  log(`education_contents: ${contents.length} içerik`);

  for (const { domain, source: listSource, isActive, note } of R.BLACKLIST) {
    await db.collection('blacklisted_domains').updateOne(
      { domain, source: listSource },
      { $set: { isActive, note }, $setOnInsert: { addedAt: now } },
      { upsert: true },
    );
  }
  log(`blacklisted_domains: ${R.BLACKLIST.length} alan adı (eTLD+1, source seed, expiresAt yok)`);

  // Demo hesapları: bilinen parola, her koşuda güncellenir.
  const hashes = new Map();
  const hashOf = (secret) => { if (!hashes.has(secret)) hashes.set(secret, bcrypt.hashSync(secret, 10)); return hashes.get(secret); };
  const createdAt = new Date(now.getTime() - 30 * 24 * 3600_000);
  const demo = {};
  for (const account of R.DEMO_ACCOUNTS) {
    demo[account.key] = await db.collection('users').findOneAndUpdate(
      { email: account.email },
      {
        $set: {
          passwordHash: hashOf(account.secret), fullName: account.fullName, role: account.role, updatedAt: now,
          preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
        },
        $setOnInsert: { lastLoginAt: null, createdAt },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }
  log(`demo hesapları: ${R.DEMO_ACCOUNTS.map((a) => a.email).join(', ')} (parola README'de)`);
  return { demo, patterns };
}

async function main() {
  const { values: flags } = parseArgs({
    options: {
      reset: { type: 'boolean', default: false },
      small: { type: 'boolean', default: false },
      'reference-only': { type: 'boolean', default: false },
      quiet: { type: 'boolean', default: false },
    },
  });
  const log = flags.quiet ? () => {} : (line) => console.log(line);
  const started = Date.now();
  const now = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  faker.seed(FAKER_SEED);

  const client = createClient('fraudshield-seed');
  await client.connect();
  try {
    const db = client.db();
    const infos = await db.listCollections({}, { nameOnly: false }).toArray();
    const missing = [...SEEDED, ...UNTOUCHED].filter((name) => !infos.some((info) => info.name === name));
    if (missing.length) throw new Error(`koleksiyon yok: ${missing.join(', ')} (önce db/init/01-collections.js)`);
    const notError = infos.filter((i) => i.type === 'collection' && SEEDED.includes(i.name) && i.options?.validationAction !== 'error');
    if (notError.length) throw new Error(`doğrulayıcısı 'error' kipinde olmayan koleksiyon: ${notError.map((i) => i.name).join(', ')}`);
    log(`# seed → ${db.databaseName} (${flags['reference-only'] ? 'yalnız referans' : flags.small ? 'küçük hacim' : 'tam hacim'}${flags.reset ? ', --reset' : ''}); doğrulayıcılar 'error' kipinde`);

    const untouchedBefore = await countAll(db, UNTOUCHED);

    if (flags.reset) {
      // drop() değil deleteMany({}): doğrulayıcılar, indeksler ve time-series ayarı yerinde kalır.
      for (const name of SEEDED) await db.collection(name).deleteMany({});
      log(`--reset: ${SEEDED.length} koleksiyon deleteMany({}) ile boşaltıldı`);
    } else if (!flags['reference-only']) {
      const demoEmails = R.DEMO_ACCOUNTS.map((a) => a.email);
      const existing = await db.collection('users').countDocuments({ email: { $nin: demoEmails } });
      if (existing > 0) throw new Error(`users koleksiyonunda ${existing} belge var: hacim verisi iki kez yazılmasın diye --reset ile çalıştırın`);
    }

    const { demo } = await seedReference(db, now, log);

    if (!flags['reference-only']) {
      const thresholds = {
        medium: (await db.collection('settings').findOne({ _id: 'risk.mediumThreshold' })).value,
        high: (await db.collection('settings').findOne({ _id: 'risk.highThreshold' })).value,
      };
      const patternDocs = await db.collection('scam_patterns').find({}).toArray();
      const active = await db.collection('model_versions').findOne({ isActive: true }, { projection: { version: 1 } });
      const t0 = Date.now();
      const volume = generateVolume({
        faker, now, small: flags.small, thresholds,
        compiledPatterns: compilePatterns(patternDocs),
        patternIds: new Map(patternDocs.map((p) => [p.code, p._id])),
        demo, passwordHash: bcrypt.hashSync(R.FAKER_USER_SECRET, 10),
        templates: await db.collection('notification_templates').find({}).toArray(),
        blacklist: R.BLACKLIST.map((b) => b.domain),
        modelVersion: active?.version ?? FALLBACK_MODEL_VERSION,
      });
      log(`hacim verisi üretildi (${((Date.now() - t0) / 1000).toFixed(1)} sn); eşikler ${thresholds.medium}/${thresholds.high}`);
      for (const [name, docs] of Object.entries(volume)) {
        const t1 = Date.now();
        await insertAll(db, name, docs);
        log(`  ${name.padEnd(24)} ${String(docs.length).padStart(6)} belge  ${((Date.now() - t1) / 1000).toFixed(1)} sn`);
      }
    }

    const untouchedAfter = await countAll(db, UNTOUCHED);
    for (const name of UNTOUCHED) {
      if (untouchedBefore[name] !== untouchedAfter[name]) throw new Error(`${name} sayısı değişti: ${untouchedBefore[name]} → ${untouchedAfter[name]}`);
    }
    const counts = await countAll(db, SEEDED);
    log('\nkoleksiyon                 belge');
    for (const name of [...SEEDED].sort((a, b) => a.localeCompare(b))) log(`${name.padEnd(26)} ${counts[name]}`);
    for (const name of UNTOUCHED) log(`${name.padEnd(26)} ${untouchedAfter[name]} (seed öncesi ${untouchedBefore[name]}, dokunulmadı)`);
    log(`\nbitti: ${((Date.now() - started) / 1000).toFixed(1)} sn`);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`seed başarısız: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { SEEDED, UNTOUCHED, createClient };
