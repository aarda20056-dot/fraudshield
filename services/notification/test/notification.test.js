// notification birim testleri: gerçek HTTP, bellekteki depo, sahte e-posta taşıyıcısı ve elle
// ilerletilen saat. Gerçek MongoDB ile aynı akış test/mongo.integration.test.js içinde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { createDelivery, LEASE_MS } from '../src/delivery.js';
import { validateNotificationRequest } from '../src/events.js';
import { createNotifier } from '../src/notifier.js';
import { renderTemplate, TemplateError, buildEmailHtml } from '../src/templates.js';
import { createMemoryRepository, TEMPLATES } from './helpers/memory-repository.js';

const REQUEST_ID = '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c';
const START = new Date('2026-12-12T10:00:00Z');
const MINUTE = 60_000;
const config = { mailFrom: 'Dolandırıcılık Kalkanı <no-reply@fraudshield.local>', frontendBaseUrl: 'http://localhost:5173', retryIntervalMs: 30_000 };

const id = (n) => `6650a0000000000000000${String(n).padStart(3, '0')}`;
const AYSE = id(1);
const MEHMET = id(2);
const ZEYNEP = id(3);
const ALI = id(4);
const FATMA = id(5);
const both = { notifications: { email: true, inApp: true }, shareMessageText: false };

const USERS = [
  { id: AYSE, fullName: 'Ayşe Demir', email: 'ayse.demo@example.com', preferences: both },
  { id: MEHMET, fullName: 'Mehmet Demir', email: 'mehmet.demo@example.com', preferences: both },
  { id: ZEYNEP, fullName: 'Zeynep Kaya', email: 'zeynep.demo@example.com', preferences: { notifications: { email: false, inApp: true }, shareMessageText: false } },
  { id: ALI, fullName: 'Ali Yılmaz', email: 'ali.demo@example.com', preferences: { notifications: { email: false, inApp: false }, shareMessageText: false } },
  { id: FATMA, fullName: 'Fatma Şahin', email: 'fatma.demo@example.com' }, // tercih alanı yok: iki kanal açık
];
const INVITE_TOKEN = 'b'.repeat(64);
const GROUPS = [
  {
    id: id(21), name: 'Demir Ailesi',
    members: [{ userId: AYSE, role: 'protected' }, { userId: MEHMET, role: 'guardian' }, { userId: ZEYNEP, role: 'guardian' }],
    invites: [{ email: 'yeni.uye@example.com', token: INVITE_TOKEN, role: 'guardian', expiresAt: new Date('2026-12-19T09:00:00Z') }],
  },
  { id: id(22), name: 'Komşular', members: [{ userId: AYSE, role: 'protected' }, { userId: ZEYNEP, role: 'guardian' }, { userId: ALI, role: 'guardian' }] },
  { id: id(23), name: 'Şahin Ailesi', members: [{ userId: FATMA, role: 'protected' }, { userId: MEHMET, role: 'guardian' }] },
];

const highRisk = (userId = AYSE, messageId = id(51)) => ({
  eventType: 'HIGH_RISK_DETECTED', userId,
  payload: { messageId, riskScore: 92, riskLevel: 'high', label: 'fraud' },
});
const familyInvite = (email = 'yeni.uye@example.com') => ({
  eventType: 'FAMILY_INVITE', userId: AYSE, payload: { groupId: id(21), email, token: INVITE_TOKEN },
});
const complaintStatus = (userId = AYSE, status = 'in_review') => ({
  eventType: 'COMPLAINT_STATUS_CHANGED', userId,
  payload: { complaintId: id(121), complaintNo: 'CMP-2026-7K2Q9XHB', status },
});

/** Her test kendi servisini açar. failMail: kaç gönderimin başarısız olacağı. */
async function start(t, { users = USERS, groups = GROUPS, templates } = {}) {
  const clock = { now: new Date(START) };
  const now = () => new Date(clock.now);
  const repository = createMemoryRepository({ users, groups, templates });
  const sent = [];
  const mail = { failures: 0 };
  const transport = {
    async sendMail(message) {
      if (mail.failures > 0) {
        mail.failures -= 1;
        throw Object.assign(new Error('connect ECONNREFUSED mailpit:1025'), { code: 'ECONNREFUSED' });
      }
      sent.push(message);
      return { messageId: `<${sent.length}@fraudshield.local>` };
    },
  };
  const logger = pino({ level: 'silent' });
  const delivery = createDelivery({ repository, transport, logger, config, now });
  const notifier = createNotifier({ repository, delivery, logger, config, now });
  const { app } = createApp({ notifier, repository, logger, now });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, raw = false) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': REQUEST_ID },
      body: raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  // Yanıttan sonra arkada başlayan ilk gönderim denemesinin bitmesini bekler.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return {
    repository, records: repository.state.notifications, sent, mail, clock, delivery, settle,
    notify: (body, raw) => call('POST', '/internal/notifications', body, raw),
    read: (notificationId, userId) => call('PATCH', `/internal/notifications/${notificationId}/read`, { userId }),
    readAll: (userId) => call('POST', '/internal/notifications/read-all', { userId }),
    call,
  };
}

const byChannel = (records, userId) => records.filter((r) => r.userId === userId).map((r) => r.channel).sort();

// ---------- Sağlık ve doğrulama ----------

test('GET /health servis adını döner', async (t) => {
  const s = await start(t);
  const res = await s.call('GET', '/health');
  assert.deepEqual(res, { status: 200, body: { status: 'ok', service: 'notification' } });
});

test('geçersiz eventType 400 ve ortak hata gövdesi döner, kayıt yazılmaz', async (t) => {
  const s = await start(t);
  const res = await s.notify({ ...highRisk(), eventType: 'SOMETHING_ELSE' });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.equal(res.body.requestId, REQUEST_ID);
  assert.deepEqual(res.body.details.issues.map((i) => i.path), ['eventType']);
  assert.equal(s.records.length, 0);
});

test('eksik userId, eksik payload alanı, bilinmeyen alan ve bozuk JSON 400 döner', async (t) => {
  const s = await start(t);
  const withoutUser = highRisk();
  delete withoutUser.userId;
  assert.equal((await s.notify(withoutUser)).status, 400);
  assert.equal((await s.notify({ ...highRisk(), payload: { messageId: id(51) } })).status, 400);
  assert.equal((await s.notify({ ...highRisk(), extra: true })).status, 400);
  assert.equal((await s.notify('{not json', true)).status, 400);
});

test('payload mesaj metni gibi fazladan alan taşıyamaz', async (t) => {
  const s = await start(t);
  const res = await s.notify({ ...highRisk(), payload: { ...highRisk().payload, messageText: 'Şifrenizi giriniz' } });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.details.issues, [{ path: 'payload.messageText', message: 'bilinmeyen alan' }]);
});

test('validateNotificationRequest üç olayın geçerli gövdesinde boş dizi döner', () => {
  for (const body of [highRisk(), familyInvite(), complaintStatus()]) assert.deepEqual(validateNotificationRequest(body), []);
  assert.equal(validateNotificationRequest(null).length, 1);
});

// ---------- Alıcı ve kanal ----------

test('HIGH_RISK_DETECTED: guardian başına in_app (sent) ve email (queued), yanıt kimlikler ve tekil alıcı sayısı', async (t) => {
  const s = await start(t);
  const res = await s.notify(highRisk(FATMA));
  assert.equal(res.status, 202);
  assert.equal(res.body.recipientCount, 1);
  assert.equal(res.body.notificationIds.length, 2);
  assert.deepEqual(byChannel(s.records, MEHMET), ['email', 'in_app']);
  const inApp = s.records.find((r) => r.channel === 'in_app');
  assert.equal(inApp.status, 'sent');
  assert.equal(inApp.title, 'Fatma Şahin şüpheli bir mesaj aldı');
  assert.match(inApp.body, /100 üzerinden 92/);
  assert.deepEqual(inApp.payload, highRisk(FATMA).payload);
  assert.equal(inApp.dedupeKey, `HIGH_RISK_DETECTED:${id(51)}:${MEHMET}:in_app`);
  assert.equal(inApp.attempts, 0);
  assert.equal(inApp.readAt, null);
  assert.deepEqual(res.body.notificationIds.sort(), s.records.map((r) => r.id).sort());
});

test('HIGH_RISK_DETECTED: iki gruptaki aynı guardian bir kez, kapalı kanal için kayıt yok, iki kanalı kapalı guardian sayılmaz', async (t) => {
  const s = await start(t);
  const res = await s.notify(highRisk(AYSE));
  assert.equal(res.body.recipientCount, 2); // Mehmet ve Zeynep; Ali'nin iki kanalı da kapalı
  assert.deepEqual(byChannel(s.records, MEHMET), ['email', 'in_app']);
  assert.deepEqual(byChannel(s.records, ZEYNEP), ['in_app']); // e-posta kapalı, iki grupta da üye
  assert.deepEqual(byChannel(s.records, ALI), []);
  assert.equal(res.body.notificationIds.length, 3);
});

test('HIGH_RISK_DETECTED: grubu olmayan kullanıcı için 202, recipientCount 0, kayıt yok', async (t) => {
  const s = await start(t);
  const res = await s.notify(highRisk(MEHMET));
  assert.deepEqual(res, { status: 202, body: { notificationIds: [], recipientCount: 0 } });
  assert.equal(s.records.length, 0);
});

test('FAMILY_INVITE: hesabı olmayan davetliye yalnız e-posta, userId null, tercihe bakılmaz', async (t) => {
  const s = await start(t);
  const res = await s.notify(familyInvite());
  assert.equal(res.body.recipientCount, 1);
  assert.equal(s.records.length, 1);
  const [record] = s.records;
  assert.equal(record.channel, 'email');
  assert.equal(record.userId, null);
  assert.equal(record.dedupeKey, `FAMILY_INVITE:${INVITE_TOKEN}:yeni.uye@example.com:email`);
  assert.equal(record.title, 'Ayşe Demir sizi aile grubuna davet etti');
  assert.match(record.body, /"Demir Ailesi" aile grubuna/);
  assert.match(record.body, new RegExp(`http://localhost:5173/family/invites/${INVITE_TOKEN}`));
  assert.match(record.body, /19\.12\.2026 tarihine kadar/);
  await s.settle();
  assert.equal(s.sent[0].to, 'yeni.uye@example.com');
});

test('FAMILY_INVITE: hesabı olan davetliye e-posta ve in_app; e-posta tercihi kapalı olsa da e-posta gider', async (t) => {
  const s = await start(t);
  const res = await s.notify(familyInvite('Zeynep.Demo@example.com'));
  assert.equal(res.body.recipientCount, 1);
  assert.deepEqual(byChannel(s.records, ZEYNEP), ['email', 'in_app']);
});

test('COMPLAINT_STATUS_CHANGED: alıcı ihbar sahibi; kullanıcı yoksa recipientCount 0', async (t) => {
  const s = await start(t);
  const res = await s.notify(complaintStatus(AYSE, 'resolved'));
  assert.equal(res.body.recipientCount, 1);
  assert.deepEqual(byChannel(s.records, AYSE), ['email', 'in_app']);
  const inApp = s.records.find((r) => r.channel === 'in_app');
  assert.equal(inApp.title, 'İhbarınızın durumu değişti');
  assert.equal(inApp.body, 'CMP-2026-7K2Q9XHB numaralı ihbarınız sonuçlandı.');
  assert.equal(inApp.dedupeKey, `COMPLAINT_STATUS_CHANGED:${id(121)}:resolved:${AYSE}:in_app`);

  const unknown = await s.notify(complaintStatus(id(99)));
  assert.deepEqual(unknown.body, { notificationIds: [], recipientCount: 0 });
});

// ---------- Tekrar ----------

test('aynı olay iki kez gelince tek kayıt kalır, aynı kimlikler döner, e-posta bir kez gider', async (t) => {
  const s = await start(t);
  const first = await s.notify(highRisk(FATMA));
  const second = await s.notify(highRisk(FATMA));
  assert.deepEqual(second.body, first.body);
  assert.equal(s.records.length, 2);
  await s.settle();
  assert.equal(s.sent.length, 1);
  // Durum değişince (yeni olay anahtarı) yeni kayıt açılır.
  await s.notify(complaintStatus(AYSE, 'in_review'));
  await s.notify(complaintStatus(AYSE, 'resolved'));
  assert.equal(s.records.filter((r) => r.eventType === 'COMPLAINT_STATUS_CHANGED').length, 4);
});

// ---------- Şablon ----------

test('e-posta: Türkçe konu, düz metin ve HTML gövde; şüpheli mesajın metni ve linki yok', async (t) => {
  const s = await start(t);
  await s.notify(highRisk(FATMA));
  await s.settle();
  const [message] = s.sent;
  assert.equal(message.to, 'mehmet.demo@example.com');
  assert.equal(message.from, config.mailFrom);
  assert.equal(message.subject, 'Yakınınıza şüpheli bir mesaj geldi');
  assert.match(message.text, /^Merhaba Mehmet Demir,/);
  assert.match(message.text, /Fatma Şahin adlı yakınınızı arayın/);
  assert.match(message.html, /<a href="http:\/\/localhost:5173">http:\/\/localhost:5173<\/a>/);
  const record = s.records.find((r) => r.channel === 'email');
  assert.equal(record.status, 'sent');
  assert.equal(record.attempts, 1);
  assert.deepEqual(record.sentAt, START);
  assert.equal(record.nextAttemptAt, null);
});

test('şablon bulunamazsa o kanalın kaydı failed olur ve alıcı sayılmaz', async (t) => {
  const s = await start(t, { templates: TEMPLATES.filter((tpl) => tpl.eventType !== 'HIGH_RISK_DETECTED' || tpl.channel !== 'email') });
  const res = await s.notify(highRisk(FATMA));
  assert.equal(res.body.recipientCount, 1); // in_app gitti
  const email = s.records.find((r) => r.channel === 'email');
  assert.equal(email.status, 'failed');
  assert.match(email.lastError, /şablon bulunamadı/);
  await s.settle();
  assert.equal(s.sent.length, 0);

  const none = await start(t, { templates: [] });
  assert.equal((await none.notify(highRisk(FATMA))).body.recipientCount, 0);
});

test('şablon eksikken failed yazılan olay, şablon eklenip tekrar gelince alıcı sayılmaz ve e-posta gitmez', async (t) => {
  // Yalnız e-postası açık bir guardian: tek kanalı şablonsuz kalırsa hiç bildirim almamıştır.
  const users = [USERS[0], { ...USERS[1], preferences: { notifications: { email: true, inApp: false }, shareMessageText: false } }];
  const groups = [{ id: id(31), name: 'Tek', members: [{ userId: AYSE, role: 'protected' }, { userId: MEHMET, role: 'guardian' }] }];
  const missing = TEMPLATES.filter((tpl) => tpl.eventType !== 'HIGH_RISK_DETECTED' || tpl.channel !== 'email');
  const s = await start(t, { users, groups, templates: missing });

  const first = await s.notify(highRisk());
  assert.equal(first.status, 202);
  assert.equal(first.body.recipientCount, 0);
  assert.equal(s.records.length, 1);
  assert.equal(s.records[0].status, 'failed');

  // Şablon mongosh ile eklendi; aynı olay (aynı messageId) yeniden geliyor.
  s.repository.state.templates.push(structuredClone(TEMPLATES.find((tpl) => tpl.eventType === 'HIGH_RISK_DETECTED' && tpl.channel === 'email')));
  const again = await s.notify(highRisk());
  assert.equal(again.status, 202);
  assert.deepEqual(again.body.notificationIds, first.body.notificationIds);
  assert.equal(again.body.recipientCount, 0, 'dedupe eski failed kaydı korur; familyNotified false kalmalı');
  assert.equal(s.records.length, 1);
  assert.equal(s.records[0].status, 'failed');
  await s.settle();
  assert.equal(s.sent.length, 0);

  // Yeni bir olay (başka messageId) artık şablonu bulur ve sayılır.
  const next = await s.notify(highRisk(AYSE, id(52)));
  assert.equal(next.body.recipientCount, 1);
});

test('tekrar gelen olayda recipientCount saklanan kayıtlara göre aynı kalır', async (t) => {
  const s = await start(t);
  const first = await s.notify(highRisk());
  const again = await s.notify(highRisk());
  assert.deepEqual(again.body, first.body);
});

test('mongosh ile değiştirilen şablon metni kod değişmeden sonraki olayda kullanılır', async (t) => {
  const s = await start(t);
  await s.notify(complaintStatus(AYSE, 'in_review'));
  s.repository.state.templates.find((tpl) => tpl.eventType === 'COMPLAINT_STATUS_CHANGED' && tpl.channel === 'in_app').body =
    'Yeni metin: {{complaintNo}} {{statusText}}.';
  await s.notify(complaintStatus(AYSE, 'resolved'));
  const bodies = s.records.filter((r) => r.channel === 'in_app').map((r) => r.body);
  assert.deepEqual(bodies, ['CMP-2026-7K2Q9XHB numaralı ihbarınız incelemeye alındı.', 'Yeni metin: CMP-2026-7K2Q9XHB sonuçlandı.']);
});

test('renderTemplate yalnız çift süslü yer tutucuyu kabul eder', () => {
  assert.deepEqual(renderTemplate({ subject: '{{ ad }} geldi', body: 'Puan: {{puan}}' }, { ad: 'Ayşe & Ali', puan: 92 }), {
    title: 'Ayşe & Ali geldi', body: 'Puan: 92',
  });
  for (const body of ['{{{html}}}', '{{#if ad}}x{{/if}}', '{{> parca}}', '{{!-- yorum --}}', '{{ad.soyad}}']) {
    assert.throws(() => renderTemplate({ subject: null, body }, {}), TemplateError, body);
  }
});

test('doldurma tek geçişlidir: değerdeki {{x}} ve $& metin kalır, prototip adları boş olur', () => {
  const variables = { ad: '{{gizli}} $& $1 $$', gizli: 'SIZDI' };
  assert.deepEqual(renderTemplate({ subject: null, body: '[{{ad}}]' }, variables), { title: '', body: '[{{gizli}} $& $1 $$]' });
  for (const name of ['constructor', 'toString', 'hasOwnProperty', 'eksik']) {
    assert.equal(renderTemplate({ subject: null, body: `<{{${name}}}>` }, {}).body, '<>', name);
  }
  assert.equal(renderTemplate({ subject: null, body: '{{ad}}' }, { ad: null }).body, '');
});

test('HTML enjeksiyonu: değerdeki etiket düz metinde olduğu gibi, HTML gövdede bir kez kaçışlı', () => {
  const variables = { ad: '<img src=x onerror="alert(1)"> & <script>x</script>' };
  const { body } = renderTemplate({ subject: null, body: 'Merhaba {{ad}},\n\nhttp://localhost:5173' }, variables);
  assert.equal(body, `Merhaba ${variables.ad},\n\nhttp://localhost:5173`, 'doldurma kaçış yapmaz');
  const html = buildEmailHtml(body, 'http://localhost:5173');
  assert.doesNotMatch(html, /<img|<script|onerror="/);
  assert.match(html, /Merhaba &lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; &lt;script&gt;x&lt;\/script&gt;,/);
});

test('çift kaçış yok: & ve tırnak HTML gövdede bir kez, düz metinde hiç kaçışlanmaz', () => {
  const { title, body } = renderTemplate({ subject: '{{ad}} geldi', body: 'Grup: {{grup}}' }, { ad: 'Ayşe & Ali', grup: `"Demir" & 'Kaya'` });
  assert.equal(title, 'Ayşe & Ali geldi');
  assert.equal(body, `Grup: "Demir" & 'Kaya'`);
  const html = buildEmailHtml(body, 'http://localhost:5173');
  assert.match(html, /Grup: &quot;Demir&quot; &amp; &#39;Kaya&#39;/);
  assert.doesNotMatch(html, /&amp;(amp|quot|#39|lt|gt);/);
});

test('uçtan uca: HTML içeren ad ve grup adı e-postada kaçışlı, kayıtta ve düz metinde olduğu gibi', async (t) => {
  const evil = '<b>Fatma</b> & "Şahin"';
  const users = USERS.map((u) => (u.id === FATMA ? { ...u, fullName: evil } : u));
  const groups = GROUPS.map((g) => (g.id === id(21) ? { ...g, name: 'Demir <i>Ailesi</i> & Co' } : g));
  const s = await start(t, { users, groups });
  await s.notify(highRisk(FATMA));
  await s.notify(familyInvite());
  await s.settle();

  const alert = s.sent.find((m) => m.to === 'mehmet.demo@example.com');
  assert.ok(alert.text.includes(`${evil} adlı yakınınızı arayın`), alert.text);
  assert.ok(alert.html.includes('&lt;b&gt;Fatma&lt;/b&gt; &amp; &quot;Şahin&quot; adlı yakınınızı arayın'), alert.html);
  assert.doesNotMatch(alert.html, /<b>|&amp;amp;|&amp;lt;/);
  const inApp = s.records.find((r) => r.eventType === 'HIGH_RISK_DETECTED' && r.channel === 'in_app' && r.userId === MEHMET);
  assert.ok(inApp.title.startsWith(evil), 'kayıt düz metin: ön yüz metin olarak basar');

  const invite = s.sent.find((m) => m.to === 'yeni.uye@example.com');
  assert.ok(invite.text.includes('Demir <i>Ailesi</i> & Co'), invite.text);
  assert.ok(invite.html.includes('Demir &lt;i&gt;Ailesi&lt;/i&gt; &amp; Co'), invite.html);
  assert.doesNotMatch(invite.html, /<i>|&amp;amp;/);
});

test('HTML gövdede değerler kaçışlıdır, yalnız uygulamanın adresi bağlantı olur', () => {
  const html = buildEmailHtml('Merhaba <script>x</script> & "Ali",\n\nhttp://localhost:5173/family/invites/abc\n\nhttp://kotu.example/x', 'http://localhost:5173');
  assert.match(html, /Merhaba &lt;script&gt;x&lt;\/script&gt; &amp; &quot;Ali&quot;,/);
  assert.match(html, /<a href="http:\/\/localhost:5173\/family\/invites\/abc">/);
  assert.doesNotMatch(html, /<a href="http:\/\/kotu/);
  assert.equal((html.match(/<p>/g) ?? []).length, 3);
});

// ---------- Yeniden deneme ----------

test('e-posta: 1 dk ve 5 dk sonra yeniden denenir, 3. başarısız denemede failed ve son hata saklanır', async (t) => {
  const s = await start(t);
  s.mail.failures = 3;
  const res = await s.notify(complaintStatus(AYSE));
  assert.equal(res.status, 202, 'yanıt gönderimi beklemez');
  await s.settle();
  const email = () => s.records.find((r) => r.channel === 'email');
  assert.equal(email().status, 'queued');
  assert.equal(email().attempts, 1);
  assert.deepEqual(email().nextAttemptAt, new Date(START.getTime() + MINUTE));

  assert.equal(await s.delivery.runDueRetries(), 0, 'zamanı gelmeden denenmez');
  s.clock.now = new Date(START.getTime() + MINUTE);
  assert.equal(await s.delivery.runDueRetries(), 1);
  assert.equal(email().attempts, 2);
  assert.deepEqual(email().nextAttemptAt, new Date(START.getTime() + 6 * MINUTE));

  s.clock.now = new Date(START.getTime() + 6 * MINUTE);
  await s.delivery.runDueRetries();
  assert.equal(email().status, 'failed');
  assert.equal(email().attempts, 3);
  assert.equal(email().nextAttemptAt, null);
  assert.equal(email().lastError, 'ECONNREFUSED: connect ECONNREFUSED mailpit:1025');
  assert.equal(s.sent.length, 0);
  assert.equal(await s.delivery.runDueRetries(), 0, 'failed kayıt bir daha denenmez');
});

test('e-posta: Mailpit açılınca bir sonraki turda gönderilir ve sent olur', async (t) => {
  const s = await start(t);
  s.mail.failures = 1;
  await s.notify(complaintStatus(AYSE));
  await s.settle();
  s.clock.now = new Date(START.getTime() + MINUTE);
  await s.delivery.runDueRetries();
  const email = s.records.find((r) => r.channel === 'email');
  assert.equal(email.status, 'sent');
  assert.equal(email.attempts, 2);
  assert.equal(email.lastError, null);
  assert.equal(s.sent.length, 1);
});

test('yeniden deneme turu kaydı kilitler: tur sürerken yenisi başlamaz', async (t) => {
  const s = await start(t);
  s.mail.failures = 1;
  await s.notify(complaintStatus(AYSE));
  await s.settle();
  s.clock.now = new Date(START.getTime() + MINUTE);
  const [first, second] = await Promise.all([s.delivery.runDueRetries(), s.delivery.runDueRetries()]);
  assert.deepEqual([first, second], [1, 0]);
  assert.equal(s.sent.length, 1);
  assert.ok(LEASE_MS > 0);
});

// ---------- Okundu uçları ----------

test('PATCH read: alıcının in_app kaydında readAt yazar, tekrarında aynı değeri döner', async (t) => {
  const s = await start(t);
  await s.notify(highRisk(FATMA));
  const inApp = s.records.find((r) => r.channel === 'in_app');
  const res = await s.read(inApp.id, MEHMET);
  assert.deepEqual(res, { status: 200, body: { id: inApp.id, readAt: START.toISOString() } });
  s.clock.now = new Date(START.getTime() + MINUTE);
  assert.equal((await s.read(inApp.id, MEHMET)).body.readAt, START.toISOString());
});

test('PATCH read: başkasının kaydı, e-posta kaydı ve olmayan kayıt 404; bozuk kimlik ve bilinmeyen alan 400', async (t) => {
  const s = await start(t);
  await s.notify(highRisk(FATMA));
  const inApp = s.records.find((r) => r.channel === 'in_app');
  const email = s.records.find((r) => r.channel === 'email');
  assert.equal((await s.read(inApp.id, AYSE)).status, 404);
  assert.equal((await s.read(email.id, MEHMET)).status, 404);
  const missing = await s.read(id(999), MEHMET);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'NOT_FOUND');
  assert.equal((await s.read('abc', MEHMET)).status, 400);
  assert.equal((await s.call('PATCH', `/internal/notifications/${inApp.id}/read`, { userId: MEHMET, readAt: 'x' })).status, 400);
  assert.equal(inApp.readAt, null);
});

test('POST read-all: yalnız o alıcının okunmamış in_app kayıtlarını işaretler', async (t) => {
  const s = await start(t);
  await s.notify(highRisk(AYSE, id(51)));
  await s.notify(highRisk(FATMA, id(52)));
  await s.read(s.records.find((r) => r.userId === MEHMET && r.channel === 'in_app').id, MEHMET);
  const res = await s.readAll(MEHMET);
  assert.deepEqual(res, { status: 200, body: { updatedCount: 1 } });
  assert.ok(s.records.filter((r) => r.userId === MEHMET && r.channel === 'in_app').every((r) => r.readAt));
  assert.equal(s.records.find((r) => r.userId === ZEYNEP).readAt, null);
  assert.equal((await s.readAll('nope')).status, 400);
});
