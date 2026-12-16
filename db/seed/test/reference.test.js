// Veritabanısız testler: referans verinin tek kaynaklarla eşitliği ve hacim üreticisinin tutarlılığı.
'use strict';

const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { ObjectId } = require('mongodb');
const { fakerTR: faker } = require('@faker-js/faker');
const { enums, istanbulDay } = require('@fraudshield/db-models');
const R = require('../lib/reference.js');
const { compilePatterns, findTriggers, normalize, topCategory } = require('../lib/patterns.js');
const { generateVolume, SMALL, DAYS } = require('../lib/volume.js');
const { SEEDED, UNTOUCHED } = require('../seed.js');

const byText = (a, b) => a.localeCompare(b);
const sorted = (list) => [...list].sort(byText);

test('roles: api-conventions §4 (user 21, admin 26) ve gateway/scripts/seed-dev-roles.mongosh.js ile aynı', () => {
  const table = R.readPermissionTable();
  assert.equal(table.user.length, 21);
  assert.equal(table.admin.length, 26);
  const updates = [];
  const source = readFileSync(path.join(R.REPO, 'gateway/scripts/seed-dev-roles.mongosh.js'), 'utf8');
  vm.runInNewContext(source, {
    db: { getCollection: () => ({ updateOne: (filter, update) => { updates.push([filter.name, update.$set.permissions]); return {}; } }) },
    print() {}, Date,
  });
  for (const [name, permissions] of updates) assert.deepEqual(sorted(Array.from(permissions)), sorted(table[name]), name);
});

test('settings: #104 anahtarları 40 / 70', () => {
  assert.deepEqual(R.SETTINGS.map((s) => [s._id, s.value]), [['risk.mediumThreshold', 40], ['risk.highThreshold', 70]]);
});

test('scam_categories: 3 seviye, yaklaşık 25 düğüm, her categorySlug ve enums kökleri ağaçta', () => {
  const nodes = R.categoryNodes();
  const slugs = new Set(nodes.map((n) => n.slug));
  assert.equal(slugs.size, nodes.length);
  assert.ok(nodes.length >= 22 && nodes.length <= 30, `düğüm sayısı ${nodes.length}`);
  assert.deepEqual([...new Set(nodes.map((n) => n.level))].sort((a, b) => a - b), [1, 2, 3]);
  for (const slug of enums.ROOT_CATEGORY_SLUGS) assert.ok(slugs.has(slug), slug);
  for (const pattern of R.readPatternFile()) assert.ok(slugs.has(pattern.categorySlug), pattern.code);
  for (const node of nodes) assert.equal(node.ancestors.length, node.level - 1, node.slug);
});

test('scam_patterns: dosya alanları değişmeden; örnek belgeler dosyayla aynı (#41, URG-001 ve CRED-001)', () => {
  const file = R.readPatternFile();
  for (const record of file) assert.deepEqual(Object.keys(record), ['code', 'categorySlug', 'type', 'pattern', 'weight', 'isActive']);
  const samples = JSON.parse(readFileSync(path.join(R.REPO, 'docs/nosql/samples/collections/scam_patterns.json'), 'utf8'));
  for (const { _id: ignored, ...sample } of samples) { // eslint-disable-line no-unused-vars
    assert.deepEqual(sample, file.find((p) => p.code === sample.code), sample.code);
  }
});

test('tetikleyiciler ml-service kuralıyla bulunuyor (normalize, keyword sınırı, en ağır kategori)', () => {
  assert.equal(normalize('ŞİFRENİZİ Giriniz'), 'sifrenizi giriniz');
  const compiled = compilePatterns(R.readPatternFile());
  const triggers = findTriggers(compiled, 'Hesabınız askıya alındı, şifrenizi giriniz. Acil!');
  assert.deepEqual(sorted(triggers.map((t) => t.patternCode)), ['CRED-001', 'URG-001', 'URG-002']);
  assert.equal(triggers.find((t) => t.patternCode === 'CRED-001').term, 'şifrenizi giriniz');
  assert.equal(topCategory(triggers), 'credential-request');
  assert.equal(findTriggers(compiled, 'acilen değil, aciliyet yok').length, 0, 'keyword kelime sınırı');
  assert.equal(topCategory([]), 'other');
});

test('blacklisted_domains: eTLD+1, .example/.test, source seed, expiresAt ve urlHash yok', () => {
  for (const entry of R.BLACKLIST) {
    assert.match(entry.domain, /^[a-z0-9-]+\.(example|test)$/);
    assert.equal(entry.source, 'seed');
    assert.equal('expiresAt' in entry, false);
    assert.equal('urlHash' in entry, false);
  }
});

test('notification_templates: 3 olay × 2 kanal; servis dosyası varsa kopya onunla aynı', () => {
  const { templates } = R.readNotificationTemplates();
  assert.deepEqual(
    sorted(templates.map((t) => `${t.eventType}:${t.channel}`)),
    sorted(enums.EVENT_TYPES.flatMap((e) => enums.NOTIFICATION_CHANNELS.map((c) => `${e}:${c}`))),
  );
  if (existsSync(R.TEMPLATE_FILE)) {
    assert.deepEqual(JSON.parse(readFileSync(R.TEMPLATE_FALLBACK, 'utf8')), JSON.parse(readFileSync(R.TEMPLATE_FILE, 'utf8')));
  }
});

test('education_contents: en az 8, benzersiz slug, kategori ağaçta', () => {
  const contents = R.readEducationContents();
  const slugs = new Set(R.categoryNodes().map((n) => n.slug));
  assert.ok(contents.length >= 8);
  assert.equal(new Set(contents.map((c) => c.slug)).size, contents.length);
  for (const c of contents) assert.ok(slugs.has(c.categorySlug), c.slug);
});

test('seed 22 koleksiyona yazar, training_samples ve model_versions listede yok', () => {
  assert.equal(SEEDED.length, 22);
  for (const name of UNTOUCHED) assert.equal(SEEDED.includes(name), false);
  const sources = ['seed.js', 'lib/volume.js', 'lib/reference.js'].map((f) => readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  assert.doesNotMatch(sources, /collection\(['"](training_samples|model_versions)['"]\)\.(insert|update|delete|replace|bulk)/);
});

test('hacim üreticisi (--small): oranlar, bantlar, gün toplamları, bildirim yükleri', () => {
  faker.seed(42);
  const now = new Date('2026-12-12T12:00:00Z');
  const user = (email, role) => ({
    _id: new ObjectId(), email, role, fullName: email, passwordHash: 'x', createdAt: new Date(now.getTime() - 30 * 864e5),
    preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
  });
  const records = R.readPatternFile();
  const v = generateVolume({
    faker, now, small: true, thresholds: { medium: 40, high: 70 },
    compiledPatterns: compilePatterns(records),
    patternIds: new Map(records.map((p) => [p.code, new ObjectId()])),
    demo: { protected: user('p@example.com', 'user'), guardian: user('g@example.com', 'user'), admin: user('a@example.com', 'admin') },
    passwordHash: '$2b$10$' + 'a'.repeat(53), templates: R.readNotificationTemplates().templates,
    blacklist: R.BLACKLIST.map((b) => b.domain), modelVersion: 'stub-0.1',
  });
  const n = SMALL.messages;
  assert.equal(v.messages.length, n);
  assert.equal(v.users.length + 3, SMALL.users);
  assert.equal(v.family_groups.length, SMALL.groups);
  const share = (key, value) => v.messages.filter((m) => key(m) === value).length / n;
  assert.equal(share((m) => m.channel, 'sms'), 0.7);
  assert.equal(share((m) => m.channel, 'whatsapp'), 0.2);
  assert.equal(share((m) => m.analysis.label, 'fraud'), 0.15);
  assert.equal(share((m) => m.analysis.label, 'advertisement'), 0.25);
  for (const m of v.messages) {
    const { riskScore: s, riskLevel: l } = m.analysis;
    assert.equal(l, s >= 70 ? 'high' : s >= 40 ? 'medium' : 'low');
    if (m.links.some((x) => x.verdict === 'malicious')) assert.ok(s >= 70);
  }
  assert.equal(v.daily_stats.length, DAYS);
  assert.equal(v.daily_stats.reduce((sum, d) => sum + d.totals.count, 0), n);
  assert.equal(v.risk_events.length, n);
  assert.equal(v.daily_stats.at(-1)._id, istanbulDay(now).day);
  const allowed = { HIGH_RISK_DETECTED: 'messageId,riskScore,riskLevel,label', FAMILY_INVITE: 'groupId,email,token', COMPLAINT_STATUS_CHANGED: 'complaintId,complaintNo,status' };
  for (const x of v.notifications) assert.equal(Object.keys(x.payload).join(','), allowed[x.eventType]);
  assert.equal(new Set(v.notifications.map((x) => x.dedupeKey)).size, v.notifications.length);
  for (const c of v.complaints) {
    if (c.complaintNo) assert.match(c.complaintNo, /^CMP-\d{4}-[A-Z0-9]{8}$/);
    if (c.rawSoapEnvelope) assert.match(c.rawSoapEnvelope.request, /<CreateComplaint xmlns="urn:fraudshield:complaint:v1">/);
    // Durum eşitleme hiç sorulmamış ihbarı önce alır: seed'inkiler sorulmuş olmalı ki yeni ihbar beklemesin.
    if (c.complaintNo) assert.ok(c.lastSyncedAt >= c.updatedAt && c.lastSyncedAt <= now, `${c.status} lastSyncedAt`);
    else assert.equal('lastSyncedAt' in c, false, 'kuruma ulaşmayan ihbar sorulmaz');
  }
  assert.ok(v.complaints.some((c) => ['received', 'in_review'].includes(c.status)), 'açık ihbar var');
  const memberIds = new Set(v.family_groups.flatMap((g) => g.members.map((m) => m.userId.toHexString())));
  for (const demo of ['p@example.com', 'g@example.com']) {
    assert.equal(v.family_groups.some((g) => g.invites.some((i) => i.email === demo)), false);
  }
  assert.equal([...memberIds].length > 0, true);
});
