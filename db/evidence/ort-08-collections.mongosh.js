// ORT-08: 24 koleksiyonun her biri için belge sayısı ve bir örnek belge.
//
// Uçtan uca akış (npm run test:e2e) koştuktan sonra admin kullanıcısıyla çalıştırılır:
//   docker cp db/evidence/ort-08-collections.mongosh.js fraudshield-mongo:/tmp/ort-08.js
//   docker exec fraudshield-mongo sh -c 'mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" \
//     --authenticationDatabase admin --file /tmp/ort-08.js'
// Başka bir veritabanı için: docker exec -e FS_DB_NAME=<ad> ...
//
// Yalnız okur. Örnek belge bir izin listesiyle (SAFE) yazılır: çıktıya yalnız listedeki alanlar
// girer, listede olmayan her alan (yeni eklenenler dahil) kendiliğinden dışarıda kalır.
// Listeye kimlik, enum, sayı ve tarih alanları alındı. Kişiyi tanıtabilecek ya da serbest metin
// taşıyan alanlar bilerek yok: e-posta, ad, telefon numarası, gönderen, mesaj metni, konu,
// bağlantı adresi, IP, tarayıcı bilgisi, davet e-postası ve token'ı, parola özeti, belirteç özeti,
// bildirim içeriği (payload/title/body), denetim ayrıntısı, ham SOAP zarfı, not ve hata metinleri.
// Sınama: db/evidence/ort-08-collections.selftest.sh, bu alanlara sahte değer yazıp çıktıda arar.

const DB_NAME = process.env.FS_DB_NAME || 'fraudshield';
const t = db.getSiblingDB(DB_NAME);

// koleksiyon → örnek belgede gösterilecek alanlar (MongoDB projeksiyonu, noktalı yol desteklenir)
const SAFE = {
  users: ['role', 'preferences', 'lastLoginAt', 'createdAt', 'updatedAt'],
  roles: ['name', 'permissions', 'createdAt'],
  devices: ['userId', 'lastSeenAt', 'createdAt'],
  sessions: ['userId', 'deviceId', 'expiresAt', 'createdAt'],
  family_groups: ['ownerId', 'members', 'invites.role', 'invites.expiresAt', 'invites.acceptedAt', 'createdAt', 'updatedAt'],
  messages: ['userId', 'channel', 'senderKind', 'countryCode', 'analysis', 'links.verdict', 'links.source', 'createdAt'],
  analysis_results: ['messageId', 'userId', 'label', 'probabilities', 'riskScore', 'riskLevel', 'modelVersion',
    'triggers.category', 'triggers.weight', 'triggers.patternCode', 'matchedPatternIds', 'familyNotified', 'steps', 'createdAt'],
  user_feedback: ['userId', 'messageId', 'isCorrect', 'suggestedLabel', 'status', 'reviewedBy', 'reviewedAt',
    'usedInModelVersion', 'createdAt', 'updatedAt'],
  link_checks: ['verdict', 'source', 'checkedAt', 'expiresAt'],
  blacklisted_domains: ['source', 'isActive', 'addedAt', 'expiresAt'],
  scam_categories: ['slug', 'name', 'parentId', 'ancestors', 'level'],
  scam_patterns: ['code', 'categorySlug', 'type', 'weight', 'isActive'],
  complaints: ['userId', 'messageId', 'category', 'complaintNo', 'status', 'statusHistory.status', 'statusHistory.at',
    'createdAt', 'updatedAt', 'lastSyncedAt'],
  institution_complaints: ['complaintNo', 'category', 'status', 'receivedAt', 'updatedAt'],
  reported_numbers: ['reportCount', 'firstReportedAt', 'lastReportedAt'],
  notifications: ['userId', 'eventType', 'channel', 'status', 'attempts', 'nextAttemptAt', 'readAt', 'sentAt', 'createdAt'],
  notification_templates: ['eventType', 'channel', 'variables', 'updatedAt'],
  training_samples: ['sampleId', 'label', 'source', 'split', 'datasetVersion', 'createdAt'],
  model_versions: ['version', 'algorithm', 'datasetVersion', 'classCounts', 'metrics.macroF1', 'isActive', 'trainedAt'],
  daily_stats: ['totals', 'updatedAt'],
  risk_events: ['ts', 'meta', 'riskScore'],
  audit_logs: ['actorId', 'actorRole', 'action', 'resource.type', 'requestId', 'at'],
  education_contents: ['slug', 'title', 'categorySlug', 'tags', 'publishedAt', 'updatedAt'],
  settings: ['value', 'updatedAt'],
};
const EXPECTED = Object.keys(SAFE);

function projection(fields) {
  return Object.fromEntries(fields.map((f) => [f, 1]));
}

// Dizilerin yalnız ilk iki öğesi; derinlik sınırı.
function shorten(value, depth = 0) {
  if (Array.isArray(value)) {
    const head = value.slice(0, 2).map((v) => shorten(v, depth + 1));
    return value.length > 2 ? [...head, `… (+${value.length - 2})`] : head;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    if (depth > 3) return '…';
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v, depth + 1)]));
  }
  return value;
}

const present = t.getCollectionInfos({ name: { $not: /^system\./ } }, { nameOnly: false });
const byName = new Map(present.map((c) => [c.name, c.type]));

print(`# ${DB_NAME}: 24 koleksiyon, belge sayısı ve örnek (${new Date().toISOString()})`);
print(`# mongo ${db.version()}`);
print('');
let missing = 0;
let empty = 0;
for (const name of EXPECTED) {
  if (!byName.has(name)) { print(`${name.padEnd(24)} YOK`); missing += 1; continue; }
  const n = t.getCollection(name).countDocuments({});
  if (n === 0) empty += 1;
  print(`${name.padEnd(24)} ${byName.get(name).padEnd(10)} countDocuments=${n}`);
}
const extra = [...byName.keys()].filter((n) => !EXPECTED.includes(n) && byName.get(n) !== 'view');
print('');
print(`beklenen: ${EXPECTED.length}, eksik: ${missing}, boş: ${empty}, beklenmeyen: ${extra.length ? extra.join(', ') : '-'}`);

print('');
print('## Örnek belgeler (en son yazılan; yalnız SAFE listesindeki alanlar)');
for (const name of EXPECTED) {
  if (!byName.has(name)) continue;
  const sort = byName.get(name) === 'timeseries' ? { ts: -1 } : { _id: -1 };
  const doc = t.getCollection(name).find({}, projection(SAFE[name])).sort(sort).limit(1).toArray()[0];
  print('');
  print(`### ${name}`);
  print(doc ? EJSON.stringify(shorten(doc), null, 2, { relaxed: true }) : '(boş)');
}
