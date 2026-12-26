// ORT-04 senaryosunun takımda olmayan adımları (D6, E5, E8, F6). Mailpit konteynerini durdurup açar;
// yalnız yerel test yığınında, depo kökünden koşulur: node docs/evidence/e2e/04-senaryo-adimlari.mjs
// Yığın varsayılan değilse: E2E_GATEWAY_URL, E2E_MAILPIT_URL, E2E_COMPOSE_PROJECT.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const L = (f) => import(pathToFileURL(`${process.cwd()}/tests/e2e/lib/${f}.mjs`));
const { api, expectStatus, health } = await L('http'); const { setupFamily, phishingText } = await L('family');
const { execInService, stopService, startService, advanceComplaintStatus } = await L('docker');
const { messagesTo } = await L('mailpit'); const { pollUntil } = await L('poll'); const { BLACKLISTED_DOMAIN } = await L('config');
const mongo = async (js) => JSON.parse(await execInService('mongo', 'sh', '-c', `mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield --eval '${js}'`));
const out = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
console.log(`# ORT-04 / K3-12: senaryo adımları D6, E5, E8, F6 · ${new Date().toISOString()}`);
out('modes', (await health()).body.modes);
const { owner, guardians: [g] } = await setupFamily({ label: 'ort04' });
const analyze = async (tag) => expectStatus(await api('POST', '/messages/analyze', { token: owner.token, body: { text: phishingText(BLACKLISTED_DOMAIN, tag), channel: 'sms', sender: '+905550000456' } }), 200, 'analiz');
const notif = (id) => mongo(`print(JSON.stringify(db.notifications.find({eventType:"HIGH_RISK_DETECTED","payload.messageId":{$in:["${id}",ObjectId("${id}")]}},{_id:0,channel:1,status:1,attempts:1,readAt:1,lastError:1}).sort({channel:1}).toArray()))`);

console.log('\n## D6 okundu işareti');
const m1 = await analyze('d6');
const item = await pollUntil(async () => (await api('GET', '/notifications', { token: g.token })).body.items.find((x) => x.payload?.messageId === m1.id), { timeoutMs: 20000, what: 'in_app' });
assert.equal(item.readAt, null);
await pollUntil(async () => (await notif(m1.id)).every((x) => x.status === 'sent') || null, { timeoutMs: 20000, what: 'sent' });
out('önce', await notif(m1.id));
out('PATCH /notifications/:id/read', String((await api('PATCH', `/notifications/${item.id}/read`, { token: g.token })).status));
const after = await notif(m1.id); out('sonra', after); assert.ok(after.find((x) => x.channel === 'in_app').readAt);

console.log('\n## E5 ihbar kayıtları');
const num = () => mongo('const r=db.reported_numbers.find({}).toArray().find(x=>Object.values(x).includes("+905550000456"));print(JSON.stringify(r?r.reportCount:0))');
const n0 = await num();
const c = expectStatus(await api('POST', '/complaints', { token: owner.token, body: { messageId: m1.id } }), 201, 'ihbar');
const cs = await mongo(`const x=db.complaints.findOne({complaintNo:"${c.complaintNo}"});print(JSON.stringify({status:x.status,statusHistory:x.statusHistory.map(h=>h.status)}))`);
const is = await mongo(`const a=db.institution_complaints.find({complaintNo:"${c.complaintNo}"}).toArray();print(JSON.stringify({kayit:a.length,status:a[0].status}))`);
const n1 = await num(); out('complaints', cs); out('institution_complaints', is); out('reported_numbers.reportCount', `${n0} → ${n1}`);
assert.deepEqual(cs.statusHistory, ['pending', 'received']); assert.equal(is.status, 'RECEIVED'); assert.equal(is.kayit, 1); assert.equal(n1, n0 + 1);

console.log('\n## E8 durum bildirimi e-postası');
out('advance-status', await advanceComplaintStatus(c.complaintNo));
const mail = await pollUntil(async () => (await messagesTo(owner.email)).find((x) => /[iİ]hbar/.test(x.Subject)), { timeoutMs: 95000, what: 'durum e-postası' });
out('ihbar sahibine', mail.Subject);
const gm = (await messagesTo(g.email)).map((x) => x.Subject); out("guardian'ın e-postaları", gm); assert.ok(!gm.some((x) => /[iİ]hbar/.test(x)));

console.log('\n## F6 Mailpit kapalı');
await stopService('mailpit'); let m2;
try {
  m2 = await analyze('f6'); out('mailpit kapalıyken analiz', { riskLevel: m2.riskLevel, familyNotified: m2.familyNotified });
  const q = await pollUntil(async () => { const e = (await notif(m2.id)).find((x) => x.channel === 'email'); return e?.attempts >= 1 ? e : null; }, { timeoutMs: 60000, what: 'attempts' });
  out('email kaydı', { status: q.status, attempts: q.attempts }); assert.equal(q.status, 'queued');
} finally { await startService('mailpit'); }
const done = await pollUntil(async () => { const e = (await notif(m2.id)).find((x) => x.channel === 'email'); return e.status === 'sent' ? e : null; }, { timeoutMs: 150000, intervalMs: 2000, what: 'sent' });
out('mailpit açılınca', { status: done.status, attempts: done.attempts });
console.log('\nSONUÇ: D6, E5, E8 (e-posta) ve F6 geçti');
