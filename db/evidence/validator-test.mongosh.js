// K4-03 doğrulayıcı kanıtı. Şemaları deneme veritabanına (fraudshield_k4_validate) kurar,
// 23 koleksiyonun her birine 1 geçerli + 1 geçersiz belge yollar; geçersizler 121
// (DocumentValidationFailure) ile reddedilmeli. Sonra sözlük dışı değerler, risk_events
// (time-series) davranışı ve TTL silmesi gösterilir. Asıl fraudshield veritabanına dokunmaz.
// Çalıştırma: bash db/evidence/03-collections.sh

const fs = require('fs');
const SAMPLES_DIR = process.env.SAMPLES_DIR || '/repo/docs/nosql/samples/collections';
const TEST_DB = 'fraudshield_k4_validate';

db.getSiblingDB(TEST_DB).dropDatabase();
globalThis.FS_TARGET_DB = TEST_DB;
load('/repo/db/init/01-collections.js');
const t = db.getSiblingDB(TEST_DB);

const sample = (name) => EJSON.parse(fs.readFileSync(`${SAMPLES_DIR}/${name}.json`, 'utf8'))[0];

// Geçersiz belge = örnek belgenin TEK bir kuralı bozulmuş kopyası.
const BREAK = {
  users: ['role sözlük dışı', (d) => { d.role = 'superadmin'; }],
  roles: ['izin biçimi <module>:<action> değil', (d) => { d.permissions = ['messages.analyze']; }],
  family_groups: ['üyelik rolü sözlük dışı', (d) => { d.members[0].role = 'parent'; }],
  devices: ['zorunlu userId yok', (d) => { delete d.userId; }],
  sessions: ['refreshTokenHash 64 hex değil', (d) => { d.refreshTokenHash = 'abc123'; }],
  messages: ['analysis.riskScore 0-100 dışında', (d) => { d.analysis.riskScore = 150; }],
  analysis_results: ['olasılık 1\'den büyük', (d) => { d.probabilities.fraud = 1.4; }],
  link_checks: ['verdict sözlük dışı', (d) => { d.verdict = 'dangerous'; }],
  scam_categories: ['slug biçimi bozuk', (d) => { d.slug = 'Bank Phishing'; }],
  scam_patterns: ['type keyword | regex değil', (d) => { d.type = 'ml'; }],
  reported_numbers: ['numara E.164 değil', (d) => { d.number = '05550000123'; }],
  blacklisted_domains: ['source sözlük dışı', (d) => { d.source = 'manual'; }],
  complaints: ['complaintNo CMP-<yıl>-<8> değil', (d) => { d.complaintNo = 'CMP-26-123'; }],
  institution_complaints: ['kurum durumu küçük harf', (d) => { d.status = 'in_review'; }],
  notifications: ['status sözlük dışı (okunma readAt\'tadır)', (d) => { d.status = 'read'; }],
  notification_templates: ['eventType sözlük dışı', (d) => { d.eventType = 'LOW_RISK'; }],
  user_feedback: ['status sözlük dışı', (d) => { d.status = 'done'; }],
  training_samples: ['split train | val | test değil', (d) => { d.split = 'dev'; }],
  model_versions: ['macroF1 sayı değil, metin', (d) => { d.metrics.macroF1 = '0.91'; }],
  daily_stats: ['saat kovası 00-23 dışında', (d) => { d.hourly['24'] = { count: 1 }; }],
  audit_logs: ['tarih date değil, metin', (d) => { d.at = '2026-12-10T10:00:00Z'; }],
  education_contents: ['zorunlu body yok', (d) => { delete d.body; }],
  settings: ['zorunlu value yok', (d) => { delete d.value; }],
};

// errInfo'dan kısa neden: ilk bozulan kural ve alan.
function reason(e) {
  const walk = (n, path) => {
    if (!n || typeof n !== 'object') return null;
    if (n.missingProperties) return `${path}eksik: ${n.missingProperties.join(',')}`;
    if (n.propertiesNotSatisfied) {
      const p = n.propertiesNotSatisfied[0];
      return walk(p.details && p.details[0], `${path}${p.propertyName}.`);
    }
    if (n.operatorName === 'additionalProperties') return `${path}fazla alan: ${n.additionalProperties.join(',')}`;
    if (n.operatorName === 'items' && Array.isArray(n.details)) {
      return walk(n.details[0], `${path.replace(/\.$/, '')}[${n.itemIndex}].`);
    }
    if (n.operatorName && n.reason) return `${path.replace(/\.$/, '')}: ${n.operatorName} (${n.reason})`;
    for (const k of Object.keys(n)) {
      const r = Array.isArray(n[k]) ? walk(n[k][0], path) : (typeof n[k] === 'object' ? walk(n[k], path) : null);
      if (r) return r;
    }
    return null;
  };
  return walk(e.errInfo && e.errInfo.details, '') || e.message;
}

function tryInsert(coll, d) {
  try { t.getCollection(coll).insertOne(d); return { ok: true }; } catch (e) { return { ok: false, code: e.code, why: reason(e) }; }
}

print(`# 1) 23 koleksiyon: 1 geçerli + 1 geçersiz belge (${TEST_DB})\n`);
let pass = 0;
const names = Object.keys(BREAK);
for (const name of names) {
  const good = tryInsert(name, sample(name));
  const bad = sample(name);
  // _id'si metin olan koleksiyonlarda (bucket, anahtar-değer) yeni bir anahtar verilir.
  if (name === 'daily_stats') bad._id = '2026-12-10';
  else if (name === 'settings') bad._id = 'risk.lowThreshold';
  else delete bad._id;
  BREAK[name][1](bad);
  const res = tryInsert(name, bad);
  const okRow = good.ok && !res.ok && res.code === 121;
  if (okRow) pass += 1;
  print(`${okRow ? '✓' : '✗'} ${name.padEnd(23)} geçerli: ${good.ok ? 'kabul' : 'RED ' + good.code} | geçersiz (${BREAK[name][0]}): ${res.ok ? 'KABUL EDİLDİ' : 'red ' + res.code + ' → ' + res.why}`);
}
print(`\nsonuç: ${pass}/${names.length} koleksiyonda geçerli kabul, geçersiz 121 ile red`);

print('\n# 2) Sözlük dışı değerler (messages)\n');
const msg = (mut) => { const d = sample('messages'); delete d._id; mut(d); return d; };
for (const [label, d] of [
  ["channel: 'telegram'", msg((d) => { d.channel = 'telegram'; })],
  ["analysis.riskLevel: 'critical' (dördüncü bant yok)", msg((d) => { d.analysis.riskLevel = 'critical'; })],
  ["analysis.label: 'scam'", msg((d) => { d.analysis.label = 'scam'; })],
  ["links[].source: 'virustotal'", msg((d) => { d.links[0].source = 'virustotal'; })],
]) {
  const r = tryInsert('messages', d);
  print(`${label.padEnd(50)} → ${r.ok ? 'KABUL EDİLDİ' : 'red ' + r.code + ' → ' + r.why}`);
}

print('\n# 2b) notifications (Kişi 3 sözleşmesi, notification-contract.md §4)\n');
const invite = sample('notifications'); delete invite._id;
Object.assign(invite, { userId: null, eventType: 'FAMILY_INVITE', channel: 'email', status: 'queued',
  payload: { email: 'davetli@example.com', token: 'tkn-demo-0001' }, dedupeKey: 'FAMILY_INVITE:tkn-demo-0001:davetli@example.com:email' });
const ri = tryInsert('notifications', invite);
print(`hesabı olmayan davetli (userId: null)                  → ${ri.ok ? 'kabul' : 'RED ' + ri.code + ' → ' + ri.why}`);
const noKey = sample('notifications'); delete noKey._id; delete noKey.dedupeKey;
const rk = tryInsert('notifications', noKey);
print(`dedupeKey yok                                          → ${rk.ok ? 'KABUL EDİLDİ' : 'red ' + rk.code + ' → ' + rk.why}`);
const dup = sample('notifications'); delete dup._id; // aynı dedupeKey ikinci kez (örnek 1. bölümde eklendi)
const rd = tryInsert('notifications', dup);
print(`aynı dedupeKey ikinci kez                              → ${rd.ok ? 'KABUL EDİLDİ' : 'red ' + rd.code + (rd.code === 11000 ? ' (benzersiz indeks)' : '')}`);

print('\n# 3) Bütün örnek belgeler (docs/nosql/samples) doğrulayıcıdan geçiyor mu?\n');
const all = db.getSiblingDB(TEST_DB + '_all');
all.dropDatabase();
globalThis.FS_TARGET_DB = TEST_DB + '_all';
load('/repo/db/init/01-collections.js');
let total = 0; let rejected = 0;
for (const f of fs.readdirSync(SAMPLES_DIR).filter((x) => x.endsWith('.json')).sort()) {
  const docs = EJSON.parse(fs.readFileSync(`${SAMPLES_DIR}/${f}`, 'utf8'));
  for (const d of docs) {
    total += 1;
    try { all.getCollection(f.slice(0, -5)).insertOne(d); } catch (e) { rejected += 1; print(`RED ${f}: ${reason(e)}`); }
  }
}
print(`örnek belge: ${total}, kabul: ${total - rejected}, red: ${rejected}`);
all.dropDatabase();

print('\n# 4) risk_events (time-series)\n');
try {
  t.createCollection('ts_validator_probe', { timeseries: { timeField: 'ts' }, validator: { $jsonSchema: { required: ['x'] } } });
  print('time-series + validator: kabul edildi');
} catch (e) { print(`time-series + validator: ${e.message}`); }
const ev = sample('risk_events'); delete ev._id;
print(`geçerli olay (ts date): ${tryInsert('risk_events', ev).ok ? 'kabul' : 'RED'}`);
const noTs = sample('risk_events'); delete noTs._id; delete noTs.ts;
const r4 = tryInsert('risk_events', noTs);
print(`ts alanı yok: ${r4.ok ? 'KABUL EDİLDİ' : 'red ' + r4.code + ' (sunucu timeField\'i zorunlu tutar)'}`);
const strTs = sample('risk_events'); delete strTs._id; strTs.ts = '2026-12-10T10:00:00Z';
const r5 = tryInsert('risk_events', strTs);
print(`ts metin: ${r5.ok ? 'KABUL EDİLDİ' : 'red ' + r5.code}`);
print('meta alanlarının sözlük denetimi yazan tarafta (gateway / packages/db-models) yapılır.');

print('\n# 5) TTL: sessions.expiresAt (expireAfterSeconds: 0)\n');
const s = sample('sessions'); delete s._id;
s.refreshTokenHash = 'f'.repeat(64);
s.expiresAt = new Date(Date.now() - 1000);
t.sessions.insertOne(s);
const started = Date.now();
let gone = false;
while (Date.now() - started < 130000) {
  if (t.sessions.countDocuments({ refreshTokenHash: s.refreshTokenHash }) === 0) { gone = true; break; }
  sleep(2000);
}
print(`süresi geçmiş oturum ${gone ? Math.round((Date.now() - started) / 1000) + ' sn içinde silindi' : '130 sn içinde SİLİNMEDİ'} (TTL monitörü 60 sn'de bir çalışır)`);

db.getSiblingDB(TEST_DB).dropDatabase();
print(`\n(deneme veritabanları ${TEST_DB} ve ${TEST_DB}_all silindi)`);
