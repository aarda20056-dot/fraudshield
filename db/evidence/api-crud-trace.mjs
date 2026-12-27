// K4-09 kanıtı (09-api-crud.sh çağırır): CRUD'u API üzerinden izler. Her çağrı için önce isteği
// (.http biçiminde), sonra veritabanındaki ilgili belgeyi çağrıdan ÖNCE ve SONRA yazar.
// Belgeleri admin kullanıcısıyla okur; aynı sorgunun mongosh hâli her bölümde yazılıdır.
//   node db/evidence/api-crud-trace.mjs <gateway-taban-URL>
// Ortam: ADMIN_TOKEN, USER_TOKEN, MONGO_ADMIN_URI. Yerel seed veritabanını DEĞİŞTİRİR: bir geri
// bildirimi onaylar; eşikleri 45/75 yapıp sonunda baştaki değerlerine geri alır (bu da audit_logs'a yazılır).
// Betik yarıda kalırsa (hata, Ctrl+C) baştaki settings belgeleri admin bağlantısıyla geri yazılır.
/* eslint-disable no-console -- komut satırı betiği, çıktısı kanıt dosyasıdır */
import { MongoClient } from 'mongodb';

const base = process.argv[2];
const { ADMIN_TOKEN, USER_TOKEN, MONGO_ADMIN_URI, MONGO_ML_URI } = process.env;
if (!base || !ADMIN_TOKEN || !USER_TOKEN || !MONGO_ADMIN_URI) {
  console.error('kullanım: ADMIN_TOKEN=… USER_TOKEN=… MONGO_ADMIN_URI=… node api-crud-trace.mjs <URL>');
  process.exit(2);
}

const client = new MongoClient(MONGO_ADMIN_URI);
const db = client.db('fraudshield');
const show = (value) => JSON.stringify(value, null, 2);
let step = 0;
let failures = 0;

const THRESHOLDS = ['risk.mediumThreshold', 'risk.highThreshold'];
let initialSettings = []; // eşik belgelerinin betik başlamadan önceki hâli

/** API ile geri alınmamış eşik varsa baştaki belgeyi doğrudan yazar (gateway kapalı olsa da çalışır). */
async function restoreThresholds() {
  for (const doc of initialSettings) {
    const { matchedCount } = await db.collection('settings').replaceOne({ _id: doc._id, value: { $ne: doc.value } }, doc);
    if (matchedCount) {
      failures += 1;
      console.log(`\nGERİ YÜKLENDİ: ${doc._id} = ${doc.value} (API adımı tamamlanmadı, admin bağlantısıyla yazıldı)`);
    }
  }
}
// Ctrl+C: süren istek biter, sonraki adım başlamaz, finally eşikleri geri yükler. İkinci Ctrl+C hemen keser.
// Ctrl+C çıktıyı yazan tee'yi de kapatır; EPIPE hatası betiği finally'den önce düşürmesin.
process.stdout.on('error', () => {});
let stopped = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stopped = true; });

/** Bir API çağrısını önce/sonra belgeleriyle yazar. */
async function trace({ crud, title, method, path, role = 'admin', body, expect, mongosh, snapshot }) {
  if (stopped) throw new Error('kullanıcı durdurdu');
  step += 1;
  const token = role === 'admin' ? ADMIN_TOKEN : USER_TOKEN;
  console.log(`\n## ${step}. ${crud} · ${title}`);
  console.log('\n```http');
  console.log(`${method} {{base}}/api/v1${path}`);
  console.log(`Authorization: Bearer {{${role}Token}}`);
  if (body !== undefined) console.log(`Content-Type: application/json\n\n${JSON.stringify(body)}`);
  console.log('```');
  const before = await snapshot();
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const answer = await res.json();
  const after = await snapshot();
  const ok = res.status === expect;
  if (!ok) failures += 1;
  console.log(`\nmongosh: \`${mongosh}\``);
  console.log(`\nÖNCE:\n${show(before)}`);
  console.log(`\nYANIT: HTTP ${res.status} (beklenen ${expect}) ${ok ? 'TAMAM' : 'HATA'}  X-Request-Id: ${res.headers.get('x-request-id')}`);
  console.log(show(answer));
  console.log(`\nSONRA:\n${show(after)}`);
  return answer;
}

try {
  const start = new Date();
  initialSettings = await db.collection('settings').find({ _id: { $in: THRESHOLDS } }).toArray();
  if (initialSettings.length !== THRESHOLDS.length) throw new Error('settings içinde iki eşik belgesi yok; önce seed yükleyin');
  const initial = Object.fromEntries(initialSettings.map(({ _id, value }) => [_id, value]));
  const trial = { 'risk.mediumThreshold': 45, 'risk.highThreshold': 75 };
  const changed = THRESHOLDS.filter((key) => initial[key] !== trial[key]).length;
  console.log(`# K4-09 · API üzerinden CRUD izi · ${start.toISOString()} · seed verisi`);

  // ------------------------------------------------------------- Read
  await trace({
    crud: 'Read', title: 'yayımlanmış eğitim içerikleri (liste, body yok)', role: 'user',
    method: 'GET', path: '/education-contents?limit=3', expect: 200,
    mongosh: "db.education_contents.find({publishedAt: {$type: 'date'}}, {_id: 0, body: 0}).sort({publishedAt: -1, slug: 1}).limit(3)",
    snapshot: () => db.collection('education_contents').find({ publishedAt: { $type: 'date' } }, { projection: { _id: 0, slug: 1, publishedAt: 1 } }).sort({ publishedAt: -1, slug: 1 }).limit(3).toArray(),
  });
  const [{ slug }] = await db.collection('education_contents').find({ publishedAt: { $type: 'date' } }).sort({ publishedAt: -1, slug: 1 }).limit(1).toArray();
  await trace({
    crud: 'Read', title: 'tek eğitim içeriği (Markdown body dahil)', role: 'user',
    method: 'GET', path: `/education-contents/${slug}`, expect: 200,
    mongosh: `db.education_contents.findOne({slug: '${slug}'}, {_id: 0, slug: 1, title: 1, updatedAt: 1})`,
    snapshot: () => db.collection('education_contents').findOne({ slug }, { projection: { _id: 0, slug: 1, title: 1, updatedAt: 1 } }),
  });
  await trace({
    crud: 'Read', title: 'bilinmeyen içerik → 404', role: 'user',
    method: 'GET', path: '/education-contents/boyle-bir-icerik-yok', expect: 404,
    mongosh: "db.education_contents.countDocuments({slug: 'boyle-bir-icerik-yok'})",
    snapshot: async () => ({ count: await db.collection('education_contents').countDocuments({ slug: 'boyle-bir-icerik-yok' }) }),
  });

  const pending = await db.collection('user_feedback').find({ status: 'pending' }).sort({ createdAt: 1, _id: 1 }).limit(1).toArray();
  const id = pending[0]._id;
  const feedbackSnapshot = () => db.collection('user_feedback').findOne({ _id: id }, { projection: { status: 1, reviewedBy: 1, reviewedAt: 1, usedInModelVersion: 1, updatedAt: 1 } });
  await trace({
    crud: 'Read', title: 'onay kuyruğu (status=pending, en eski önce, modelLabel messages\'tan)',
    method: 'GET', path: '/admin/feedback?status=pending&limit=2', expect: 200,
    mongosh: "db.user_feedback.find({status: 'pending'}).sort({createdAt: 1, _id: 1}).limit(2)",
    snapshot: async () => ({ pending: await db.collection('user_feedback').countDocuments({ status: 'pending' }) }),
  });

  // ------------------------------------------------------------- Update (+ Create: audit_logs)
  const auditCount = () => db.collection('audit_logs').countDocuments({ at: { $gte: start } });
  await trace({
    crud: 'Update + Create', title: 'geri bildirimi onayla (koşullu güncelleme, 1 audit_logs kaydı)',
    method: 'PATCH', path: `/admin/feedback/${id}`, body: { status: 'approved' }, expect: 200,
    mongosh: `db.user_feedback.findOne({_id: ObjectId('${id}')}) ; db.audit_logs.countDocuments({at: {$gte: ISODate('${start.toISOString()}')}})`,
    snapshot: async () => ({ user_feedback: await feedbackSnapshot(), newAuditLogs: await auditCount() }),
  });
  await trace({
    crud: 'Update', title: 'aynı geri bildirime ikinci karar → 409, belge değişmez',
    method: 'PATCH', path: `/admin/feedback/${id}`, body: { status: 'rejected' }, expect: 409,
    mongosh: `db.user_feedback.findOne({_id: ObjectId('${id}')})`,
    snapshot: async () => ({ user_feedback: await feedbackSnapshot(), newAuditLogs: await auditCount() }),
  });
  await trace({
    crud: 'Update', title: 'user rolü → 403, belge değişmez', role: 'user',
    method: 'PATCH', path: `/admin/feedback/${id}`, body: { status: 'rejected' }, expect: 403,
    mongosh: `db.user_feedback.findOne({_id: ObjectId('${id}')}, {status: 1})`,
    snapshot: async () => ({ status: (await feedbackSnapshot()).status }),
  });

  const settingsSnapshot = () => db.collection('settings').find({}, { projection: { value: 1, updatedBy: 1, updatedAt: 1 } }).sort({ _id: 1 }).toArray();
  await trace({
    crud: 'Read', title: 'risk eşikleri',
    method: 'GET', path: '/admin/settings', expect: 200,
    mongosh: 'db.settings.find()',
    snapshot: settingsSnapshot,
  });
  await trace({
    crud: 'Update + Create', title: 'eşikleri 45 / 75 yap (anahtar başına 1 audit_logs kaydı)',
    method: 'PUT', path: '/admin/settings', body: trial, expect: 200,
    mongosh: 'db.settings.find()',
    snapshot: async () => ({ settings: await settingsSnapshot(), newAuditLogs: await auditCount() }),
  });
  await trace({
    crud: 'Update', title: 'kural dışı eşik (medium ≥ high) → 400, belge değişmez',
    method: 'PUT', path: '/admin/settings', body: { 'risk.mediumThreshold': 80 }, expect: 400,
    mongosh: 'db.settings.find()',
    snapshot: async () => ({ settings: (await settingsSnapshot()).map(({ _id, value }) => ({ _id, value })) }),
  });
  await trace({
    crud: 'Update', title: '$ ile başlayan anahtar → 400',
    method: 'PUT', path: '/admin/settings', body: { $set: { 'risk.mediumThreshold': 1 } }, expect: 400,
    mongosh: 'db.settings.find()',
    snapshot: async () => ({ settings: (await settingsSnapshot()).map(({ _id, value }) => ({ _id, value })) }),
  });
  await trace({
    crud: 'Update + Create', title: `eşikleri baştaki değerlerine geri al (${initial['risk.mediumThreshold']} / ${initial['risk.highThreshold']})`,
    method: 'PUT', path: '/admin/settings', body: initial, expect: 200,
    mongosh: 'db.settings.find()',
    snapshot: async () => ({ settings: await settingsSnapshot(), newAuditLogs: await auditCount() }),
  });

  // ------------------------------------------------------------- ml-service tarafı (Kişi 1)
  if (MONGO_ML_URI) {
    console.log(`\n## ${step + 1}. Read + Update · ml_service kullanıcısı onaylı geri bildirimi okur ve usedInModelVersion yazar`);
    console.log('\nmongosh (ml_service): `db.user_feedback.find({status: \'approved\', usedInModelVersion: null})` ; `updateOne({_id, status: \'approved\'}, {$set: {usedInModelVersion: …}})`');
    const ml = new MongoClient(MONGO_ML_URI);
    try {
      const feedback = ml.db('fraudshield').collection('user_feedback');
      const found = await feedback.findOne({ _id: id, status: 'approved', usedInModelVersion: null }, { projection: { status: 1, usedInModelVersion: 1 } });
      const { modifiedCount } = await feedback.updateOne({ _id: id, status: 'approved' }, { $set: { usedInModelVersion: 'k4-09-trace' } });
      const after = await feedback.findOne({ _id: id }, { projection: { status: 1, reviewedBy: 1, usedInModelVersion: 1 } });
      const ok = Boolean(found) && modifiedCount === 1 && after.usedInModelVersion === 'k4-09-trace';
      if (!ok) failures += 1;
      console.log(`\nÖNCE (ml_service okuması):\n${show(found)}\n\nSONRA:\n${show(after)}\n\n${ok ? 'TAMAM' : 'HATA'}  ml_service onaylı kaydı okudu ve usedInModelVersion yazdı (admin onayı alanlarına dokunmadan)`);
    } finally {
      await ml.close();
    }
    step += 1;
  }

  // ------------------------------------------------------------- Create: audit_logs (REST ucu yok)
  console.log(`\n## ${step + 1}. Create · bu izde oluşan audit_logs kayıtları (REST ucu yok; admin kullanıcısıyla okunur)`);
  console.log(`\nmongosh: \`db.audit_logs.find({at: {$gte: ISODate('${start.toISOString()}')}}).sort({at: 1})\``);
  const logs = await db.collection('audit_logs').find({ at: { $gte: start } }, { projection: { _id: 0, ip: 0 } }).sort({ at: 1, _id: 1 }).toArray();
  console.log(show(logs));
  const expected = 1 + changed + changed; // 1 onay + değişen anahtarlar (45/75) + geri alınan anahtarlar
  if (logs.length !== expected) failures += 1;
  console.log(`\n${logs.length === expected ? 'TAMAM' : 'HATA'}  ${logs.length} audit_logs kaydı (beklenen ${expected}: her başarılı yazma için değişen kayıt başına 1)`);
  console.log(failures ? `\nSONUÇ: ${failures} denetim başarısız` : `\nSONUÇ: ${step} adımın hepsi beklenen sonucu verdi (API çağrıları ve ml_service adımı); önce/sonra belgeleri yukarıda`);
} catch (err) {
  failures += 1;
  console.log(`\nSONUÇ: HATA: ${err.message}`);
} finally {
  try {
    await restoreThresholds();
  } catch (err) {
    failures += 1;
    console.error(`eşikler geri yüklenemedi (${err.message}); elle yazın: ${JSON.stringify(initialSettings)}`);
  }
  await client.close();
}
process.exitCode = failures ? 1 : 0;
