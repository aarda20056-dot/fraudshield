// ORT-04 (#64): senaryonun her adımından sonra mongosh ile fraudshield veritabanına bakar.
// ml-service, link-check ve complaint-soap'u durdurup açar; yalnız yerel deneme yığınında, tam seed'den sonra,
// depo kökünden koşulur: node docs/evidence/mongo/13-ort04-scenario/adimlar.mjs
// Yığın varsayılan değilse: E2E_GATEWAY_URL, E2E_MAILPIT_URL, E2E_COMPOSE_PROJECT.
// Kullanıcılar rastgeledir; e-posta, parola, davet anahtarı ve oturum belirteci çıktıya yazılmaz.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const lib = (name) => import(pathToFileURL(`${process.cwd()}/tests/e2e/lib/${name}.mjs`));
const { api, expectStatus, expectError, health } = await lib('http');
const { setupFamily } = await lib('family');
const { execInService, stopService, startService, advanceComplaintStatus } = await lib('docker');
const { pollUntil } = await lib('poll');

// Metinler docs/integration-scenario.md "Örnek mesajlar" tablosundandır.
const M1 = { sender: '+905550000123', text: 'Kargonuz adres hatası nedeniyle teslim edilemedi. 24 saat içinde http://kargo-teslimat-dogrula.example/odeme adresinden 14,90 TL ödeyip adresinizi güncelleyin, aksi halde gönderiniz iade edilecektir.' };
const M2 = { sender: 'MODAEVI', text: "Sezon sonu indirimi başladı! Tüm ürünlerde %40 indirim hafta sonuna kadar mağazalarımızda. SMS almak istemiyorsanız RET yazıp 3456'ya gönderin." };
const M3 = { sender: '+905320000456', text: 'Anne akşam yemeğe geliyorum, markete uğrayacağım. Bir şey lazım mı?' };
const M4 = { sender: '+905550000789', text: 'Paketiniz teslim edilemedi, adresinizi dogrulayin: http://testsafebrowsing.appspot.com/s/phishing.html' };
const TEST_DOMAIN = 'testsafebrowsing.appspot.com';

const SHELL = 'mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield --eval "$1"';
const mongo = async (js) => JSON.parse(await execInService('mongo', 'sh', '-c', SHELL, 'sh', `print(EJSON.stringify(${js}))`));
const log = (line = '') => console.log(line);
const section = (title) => log(`\n## ${title}`);
/** Sorguyu ve sonucunu yazar, sonucu döndürür. */
async function query(js) {
  const result = await mongo(js);
  log(`> ${js}`);
  log(JSON.stringify(result, null, Array.isArray(result) || typeof result === 'object' ? 1 : 0).replace(/\n\s*/g, ' '));
  return result;
}
const ok = (condition, text) => { assert.ok(condition, text); log(`  TAMAM  ${text}`); };
const equal = (actual, expected, text) => { assert.deepEqual(actual, expected, text); log(`  TAMAM  ${text}`); };
const id = (value) => `ObjectId("${value}")`;

const modes = (await health()).body.modes;
log(`# ORT-04: senaryonun adım adım mongosh çıktıları · ${new Date().toISOString()}`);
log(`modes: ${JSON.stringify(modes)}`);
equal(modes, { modelBackend: 'real', safeBrowsingMode: 'live' }, 'gerçek model ve canlı Safe Browsing');

section('A2-A4 aile grubu');
const { owner, group, guardians: [guardian] } = await setupFamily({ label: 'ort04' });
const family = await query(`db.family_groups.findOne({_id: ${id(group.id)}}, {_id: 0, "members.role": 1, "invites.role": 1, "invites.acceptedAt": 1})`);
equal(family.members.map((m) => m.role), ['protected', 'guardian'], 'kuran kişi protected, daveti kabul eden guardian');
ok(family.invites[0].acceptedAt, 'davetin acceptedAt alanı dolu');

const analyze = async (message) => expectStatus(await api('POST', '/messages/analyze', { token: owner.token, body: { ...message, channel: 'sms' } }), 200, 'analiz');
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const counters = async () => ({
  daily: (await mongo(`db.daily_stats.findOne({_id: "${day}"}, {"totals.count": 1})`))?.totals.count ?? 0,
  events: await mongo('db.risk_events.countDocuments()'),
});
async function analysis(code, message, label, riskLevels) {
  section(`${code}`);
  const before = await counters();
  const response = await analyze(message);
  const stored = await query(`db.messages.findOne({_id: ${id(response.id)}}, {_id: 0, channel: 1, sender: 1, analysis: 1, links: 1})`);
  const result = await query(`db.analysis_results.findOne({messageId: ${id(response.id)}}, {_id: 0, label: 1, riskScore: 1, riskLevel: 1, modelVersion: 1, familyNotified: 1, "triggers.category": 1, "steps.name": 1})`);
  const event = await query(`db.risk_events.find({"meta.label": "${response.label}", riskScore: ${response.riskScore}}, {_id: 0}).sort({ts: -1}).limit(1).toArray()`);
  const after = await counters();
  log(`daily_stats["${day}"].totals.count: ${before.daily} → ${after.daily} · risk_events: ${before.events} → ${after.events}`);
  equal(result.label, label, `etiket ${label}`);
  ok(riskLevels.includes(result.riskLevel), `risk seviyesi ${result.riskLevel}`);
  equal([stored.analysis.label, stored.analysis.riskScore], [result.label, result.riskScore], 'messages ile analysis_results aynı sonucu taşıyor');
  ok(Math.abs(new Date(event[0].ts.$date) - Date.now()) < 30_000, 'risk_events kaydı bu analizin');
  equal([after.daily - before.daily, after.events - before.events], [1, 1], 'daily_stats ve risk_events birer arttı');
  return { response, stored, result };
}
const { result: r3 } = await analysis('B1 gündelik mesaj (M3)', M3, 'normal', ['low']);
equal(r3.familyNotified, false, 'aileye bildirim gitmedi');
const { result: r2 } = await analysis('B2 kampanya (M2)', M2, 'advertisement', ['low', 'medium']);
equal(r2.familyNotified, false, 'aileye bildirim gitmedi');
const { response: m1, result: r1 } = await analysis('B3, B5 sahte kargo (M1)', M1, 'fraud', ['high']);
equal(r1.steps.map((s) => s.name), ['classify', 'link_check', 'reported_number', 'persist', 'notify'], 'beş adım da kayıtlı');
equal(r1.familyNotified, true, 'aileye bildirim gitti');

section('C1-C2 canlı Safe Browsing (M4)');
equal(await query(`db.blacklisted_domains.countDocuments({domain: "${TEST_DOMAIN}"})`), 0, 'deneme alan adı önceden kara listede yok');
const m4 = await analyze(M4);
const linksOf = (messageId) => query(`db.messages.findOne({_id: ${id(messageId)}}, {_id: 0, links: 1, "analysis.riskScore": 1, "analysis.riskLevel": 1})`);
const first = await linksOf(m4.id);
equal([first.links[0].verdict, first.links[0].source], ['malicious', 'safe_browsing'], 'bağlantı Google tarafından zararlı bulundu');
ok(first.analysis.riskScore >= 70, 'risk puanı en az 70');
const listed = await query(`db.blacklisted_domains.findOne({domain: "${TEST_DOMAIN}"}, {_id: 0, domain: 1, source: 1, isActive: 1, note: 1})`);
equal([listed.source, listed.isActive], ['safe_browsing', true], 'alan adı kara listeye eklendi');
section('C3 aynı mesaj ikinci kez');
equal((await linksOf((await analyze(M4)).id)).links[0].source, 'blacklist', 'sonuç bu kez kara listeden geldi');

section('D1 aile bildirimi');
const alerts = `db.notifications.find({eventType: "HIGH_RISK_DETECTED", "payload.messageId": {$in: ["${m1.id}", ${id(m1.id)}]}}, {_id: 0, userId: 1, channel: 1, status: 1, payload: 1, readAt: 1}).sort({channel: 1}).toArray()`;
await pollUntil(async () => { const rows = await mongo(alerts); return rows.length === 2 && rows.every((r) => r.status === 'sent'); }, { timeoutMs: 20_000, what: 'iki bildirim sent' });
const sent = await query(alerts);
equal(sent.map((r) => [r.channel, r.status]), [['email', 'sent'], ['in_app', 'sent']], 'e-posta ve uygulama içi bildirim gönderildi');
ok(sent.every((r) => r.userId.$oid === guardian.id), "ikisinin de alıcısı guardian");
ok(!JSON.stringify(sent).includes('kargo'), 'bildirim kaydı mesaj metni ya da bağlantı taşımıyor');
section('D6 okundu işareti');
const item = (await api('GET', '/notifications', { token: guardian.token })).body.items.find((n) => n.payload?.messageId === m1.id);
expectStatus(await api('PATCH', `/notifications/${item.id}/read`, { token: guardian.token }), 200, 'okundu');
ok((await query(`db.notifications.findOne({_id: ${id(item.id)}}, {_id: 0, channel: 1, readAt: 1})`)).readAt, 'readAt doldu');

const reportCount = () => mongo(`db.reported_numbers.findOne({number: "${M1.sender}"})?.reportCount ?? 0`);
const complain = (messageId) => api('POST', '/complaints', { token: owner.token, body: { messageId } });
const complaintOf = (messageId) => `db.complaints.findOne({messageId: ${id(messageId)}}, {_id: 0, complaintNo: 1, status: 1, "statusHistory.status": 1, reportedNumber: 1})`;
section('E1, E5 ihbar (M1)');
const countBefore = await reportCount();
const complaint = expectStatus(await complain(m1.id), 201, 'ihbar');
const received = await query(complaintOf(m1.id));
equal(received.statusHistory.map((h) => h.status), ['pending', 'received'], 'durum geçmişi pending → received');
ok(/^CMP-\d{4}-[A-Z0-9]{8}$/.test(received.complaintNo), 'kurumun verdiği ihbar numarası kayıtlı');
const institution = `db.institution_complaints.find({complaintNo: "${complaint.complaintNo}"}, {_id: 0, complaintNo: 1, status: 1, reportedNumber: 1}).toArray()`;
equal((await query(institution)).map((c) => c.status), ['RECEIVED'], 'kurum tarafında tek kayıt, RECEIVED');
const number = await query(`db.reported_numbers.findOne({number: "${M1.sender}"}, {_id: 0, number: 1, reportCount: 1})`);
equal(number.reportCount, countBefore + 1, `ihbar sayacı ${countBefore} → ${number.reportCount}`);
section('E2 aynı ihbar yeniden');
expectError(await complain(m1.id), 409, 'COMPLAINT_ALREADY_EXISTS', 'tekrar');
equal(await query(`db.complaints.countDocuments({messageId: ${id(m1.id)}})`), 1, '409 döndü, kayıt sayısı değişmedi');

section('E6-E8 durum değişimi');
log(`advance-status: ${await advanceComplaintStatus(complaint.complaintNo)}`);
equal((await query(institution)).map((c) => c.status), ['IN_REVIEW'], 'kurum kaydı IN_REVIEW');
await pollUntil(async () => (await mongo(complaintOf(m1.id))).status === 'in_review', { timeoutMs: 95_000, intervalMs: 2000, what: 'durum eşitleme' });
equal((await query(complaintOf(m1.id))).statusHistory.map((h) => h.status), ['pending', 'received', 'in_review'], 'eşitleme işi geçmişe in_review ekledi');
const changed = `db.notifications.find({eventType: "COMPLAINT_STATUS_CHANGED", "payload.complaintNo": "${complaint.complaintNo}"}, {_id: 0, userId: 1, channel: 1, status: 1, payload: 1}).sort({channel: 1}).toArray()`;
await pollUntil(async () => { const rows = await mongo(changed); return rows.length === 2 && rows.every((r) => r.status === 'sent'); }, { timeoutMs: 20_000, what: 'durum bildirimi' });
ok((await query(changed)).every((r) => r.userId.$oid === owner.id), 'bildirim ihbarı yapana gitti, guardian\'a değil');

/** Servis kapalıyken işi yapar, sonra servisi açıp sağlıklı olmasını bekler. */
async function whileStopped(service, healthKey, action) {
  await stopService(service);
  try { return await action(); } finally {
    await startService(service);
    await pollUntil(async () => (await health()).body.services[healthKey] === 'up', { timeoutMs: 90_000, what: `${service} açılışı` });
  }
}
section('F1 ml-service kapalı');
await whileStopped('ml-service', 'mlService', async () => {
  const before = await query('db.messages.countDocuments()');
  expectError(await api('POST', '/messages/analyze', { token: owner.token, body: { ...M1, channel: 'sms' } }), 503, 'ML_UNAVAILABLE', 'analiz');
  equal(await query('db.messages.countDocuments()'), before, '503 ML_UNAVAILABLE döndü, messages\'a kayıt düşmedi');
});
section('F2 complaint-soap kapalı (M4 ihbar edilir)');
await whileStopped('complaint-soap', 'complaintSoap', async () => {
  expectError(await complain(m4.id), 502, 'COMPLAINT_SERVICE_UNAVAILABLE', 'ihbar');
  equal((await query(complaintOf(m4.id))).status, 'failed', '502 döndü, ihbar failed olarak saklandı');
});
section('F3 complaint-soap açıldı, aynı ihbar yeniden');
const retried = await complain(m4.id);
ok([200, 201].includes(retried.status), `yeniden gönderme HTTP ${retried.status}`);
equal((await query(complaintOf(m4.id))).status, 'received', 'aynı kayıt received oldu');
equal(await query(`db.institution_complaints.countDocuments({clientReferenceNo: "${m4.id}"})`), 1, 'kurumda tek kayıt var');
section('F4 link-check kapalı');
const unchecked = await whileStopped('link-check', 'linkCheck', () => analyze(M1));
const link = (await linksOf(unchecked.id)).links[0];
equal([link.verdict, link.source ?? null], ['unknown', null], 'analiz sürdü, bağlantı unknown');

log('\nSONUÇ: 10 koleksiyonda beklenen kayıtlar var; A2-A4, B1-B3, B5, C1-C3, D1, D6, E1, E2, E5-E8, F1-F4 geçti');
