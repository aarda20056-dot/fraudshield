// ORT-08: 24 koleksiyonun her biri için belge sayısı ve bir örnek belge.
//
// Uçtan uca akış (npm run test:e2e) koştuktan sonra admin kullanıcısıyla çalıştırılır:
//   docker cp db/evidence/ort-08-collections.mongosh.js fraudshield-mongo:/tmp/ort-08.js
//   docker exec fraudshield-mongo mongosh --quiet -u admin -p "$MONGO_ADMIN_PASSWORD" \
//     --authenticationDatabase admin fraudshield --file /tmp/ort-08.js
//
// Yalnız okur. Örnek belgede parola özeti, belirteç ve davet token'ı gibi gizli alanlar
// çıktıya girmez (HIDE); uzun metinler kısaltılır.

const EXPECTED = [
  'users', 'roles', 'devices', 'sessions', 'family_groups', 'messages', 'analysis_results',
  'user_feedback', 'link_checks', 'blacklisted_domains', 'scam_categories', 'scam_patterns',
  'complaints', 'institution_complaints', 'reported_numbers', 'notifications',
  'notification_templates', 'training_samples', 'model_versions', 'daily_stats', 'risk_events',
  'audit_logs', 'education_contents', 'settings',
];

const HIDE = /^(passwordHash|refreshTokenHash|tokenHash|token|deviceKey|rawSoapEnvelope|payload)$/;

function clean(value, depth = 0) {
  if (Array.isArray(value)) {
    const head = value.slice(0, 2).map((v) => clean(v, depth + 1));
    return value.length > 2 ? [...head, `… (+${value.length - 2})`] : head;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = HIDE.test(k) ? '<gizlendi>' : depth > 2 ? '…' : clean(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 80) return `${value.slice(0, 77)}...`;
  return value;
}

const present = db.getCollectionInfos({ name: { $not: /^system\./ } }, { nameOnly: false });
const byName = new Map(present.map((c) => [c.name, c.type]));

print(`# fraudshield: 24 koleksiyon, belge sayısı ve örnek (${new Date().toISOString()})`);
print(`# mongo ${db.version()}`);
print('');
let missing = 0;
let empty = 0;
for (const name of EXPECTED) {
  if (!byName.has(name)) { print(`${name.padEnd(24)} YOK`); missing += 1; continue; }
  const n = db.getCollection(name).countDocuments({});
  if (n === 0) empty += 1;
  print(`${name.padEnd(24)} ${byName.get(name).padEnd(10)} countDocuments=${n}`);
}
const extra = [...byName.keys()].filter((n) => !EXPECTED.includes(n) && byName.get(n) !== 'view');
print('');
print(`beklenen: ${EXPECTED.length}, eksik: ${missing}, boş: ${empty}, beklenmeyen: ${extra.length ? extra.join(', ') : '-'}`);

print('');
print('## Örnek belgeler (en son yazılan, gizli alanlar çıkarıldı)');
for (const name of EXPECTED) {
  if (!byName.has(name)) continue;
  const sort = byName.get(name) === 'timeseries' ? { ts: -1 } : { _id: -1 };
  const doc = db.getCollection(name).find({}).sort(sort).limit(1).toArray()[0];
  print('');
  print(`### ${name}`);
  print(doc ? EJSON.stringify(clean(doc), null, 2, { relaxed: true }) : '(boş)');
}
