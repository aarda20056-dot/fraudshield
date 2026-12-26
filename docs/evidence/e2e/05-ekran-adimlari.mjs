// ORT-04 senaryosunun ekran adımları: A5, D2, D6, E8, F1–F4 (iki ayrı tarayıcı oturumu, gerçek Chrome/Edge).
// ml-service, link-check ve complaint-soap'u durdurup açar: YALNIZ tek kullanımlık yerel yığında koşulur.
// Yığın: VITE_USE_MOCKS=false, STATUS_STEP_SECONDS=60, npm run seed -- --reset --reference-only.
// Depo kökünden: npm i --no-save playwright@1 && node docs/evidence/e2e/05-ekran-adimlari.mjs
// Ortam: E2E_COMPOSE_PROJECT, UI, BROWSER_CHANNEL (chrome | msedge), OUT, PLAYWRIGHT_MODULE (kurulu paketin yolu).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const root = (f) => import(pathToFileURL(`${process.cwd()}/${f}`));
const L = (f) => root(`tests/e2e/lib/${f}.mjs`);
const { api, expectStatus, health } = await L('http'); const { waitForInviteToken } = await L('mailpit');
const { execInService, stopService, startService, advanceComplaintStatus, containerId } = await L('docker');
const { pollUntil } = await L('poll'); const { BLACKLISTED_DOMAIN } = await L('config'); const { phishingText } = await L('family');
const tr = (await root('frontend/src/locales/tr.js')).default;
const pw = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE) : 'playwright');
const { chromium } = pw.default ?? pw;
const UI = process.env.UI ?? 'http://localhost:5173'; const OUT = process.env.OUT ?? 'docs/evidence/e2e/05-ekran';
mkdirSync(OUT, { recursive: true });

const out = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const mongo = async (js) => JSON.parse(await execInService('mongo', 'sh', '-c', `mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield --eval '${js}'`));
const up = (key) => pollUntil(async () => (await health()).body.services[key] === 'up', { timeoutMs: 90000, what: `${key} up` });
const startedAt = () => execInService('gateway', 'cut', '-d', ' ', '-f22', '/proc/1/stat'); // gateway sürecinin başlangıcı

console.log(`# ORT-04 / #64: ekran adımları A5, D2, D6, E8, F1–F4 · ${new Date().toISOString()}`);
out('modes', (await health()).body.modes);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
out('tarayıcı', `${process.env.BROWSER_CHANNEL ?? 'chrome'} ${browser.version()}`);

// Kullanıcı API ile kaydolur (parola rastgele, yazılmaz), giriş ekrandan yapılır.
async function person(label, fullName) {
  const email = `ekran-${label}-${randomUUID().slice(0, 8)}@example.com`; const password = randomUUID();
  expectStatus(await api('POST', '/auth/register', { body: { email, password, fullName } }), 201, 'kayıt');
  const token = expectStatus(await api('POST', '/auth/login', { body: { email, password } }), 200, 'giriş').accessToken;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' })).newPage();
  const p = { email, token, page, crashes: [], api: [] };
  page.on('pageerror', (e) => p.crashes.push(e.message));
  page.on('response', (r) => { if (r.url().includes('/api/v1/')) p.api.push({ method: r.request().method(), path: new URL(r.url()).pathname, status: r.status(), body: () => r.json() }); });
  await page.goto(`${UI}/login`);
  await page.fill('#login-email', email); await page.fill('#login-password', password);
  await page.click('button[type=submit]'); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  p.shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' });
  p.badge = async () => Number((await page.getByTestId('notification-bell').getAttribute('aria-label')).match(/\((\d+)/)?.[1] ?? 0);
  return p;
}
const response = (page, method, part) => page.waitForResponse((r) => r.request().method() === method && r.url().includes(part), { timeout: 30000 });
async function analyze(p, tag, { fresh = true } = {}) {
  if (fresh) await p.page.goto(`${UI}/analyze`);
  await p.page.fill('#analyze-text', phishingText(BLACKLISTED_DOMAIN, tag)); await p.page.fill('#analyze-sender', '+905550000456');
  const [res] = await Promise.all([response(p.page, 'POST', '/messages/analyze'), p.page.locator('form button[type=submit]').click()]);
  return { status: res.status(), body: await res.json() };
}
const errorText = async (scope) => { const box = scope.locator('.fs-error-box').first(); await box.waitFor(); return (await box.innerText()).split('\n').map((s) => s.trim()).filter(Boolean); };
const reportButton = (page) => page.getByRole('button', { name: tr.buttons.reportComplaint, exact: true });
async function report(p) {
  await reportButton(p.page).click(); const dialog = p.page.getByRole('dialog'); await dialog.getByRole('checkbox').check();
  const [res] = await Promise.all([response(p.page, 'POST', '/complaints'), dialog.getByRole('button', { name: tr.buttons.reportComplaint, exact: true }).click()]);
  return { status: res.status(), body: await res.json(), dialog };
}
// "Ekran çökmedi": JS hatası yok, menü duruyor ve kullanıcı başka sayfaya geçebiliyor.
async function alive(p, label) { assert.deepEqual(p.crashes, []); assert.ok(await p.page.getByTestId('notification-bell').isVisible()); out('ekran ayakta', `${label}; yakalanmamış JS hatası 0`); }

const stopped = new Set();
const stop = async (s) => { stopped.add(s); await stopService(s); };
const start = async (s, key) => { await startService(s); await up(key); stopped.delete(s); };
try {
  const K = await person('korunan', 'Korunan Deneme'); const G = await person('yakin', 'Yakın Deneme');
  const group = expectStatus(await api('POST', '/family-groups', { token: K.token, body: { name: 'Ekran denemesi' } }), 201, 'grup');
  expectStatus(await api('POST', `/family-groups/${group.id}/invites`, { token: K.token, body: { email: G.email } }), 201, 'davet');
  const { token: invite } = await waitForInviteToken(G.email);

  console.log('\n## A5 kabul edilmiş davet bağlantısı');
  const accept = async () => { await G.page.goto(`${UI}/family/invites/${invite}`); const [r] = await Promise.all([response(G.page, 'POST', '/family-invites/'), G.page.getByRole('button', { name: 'Daveti kabul et' }).click()]); return { status: r.status(), body: await r.json() }; };
  const first = await accept(); out('ilk açılış', String(first.status)); assert.equal(first.status, 200); await G.page.waitForURL('**/family');
  const again = await accept(); out('ikinci açılış', `${again.status} ${again.body.code}`); assert.equal(again.status, 409); assert.equal(again.body.code, 'FAMILY_INVITE_ALREADY_ACCEPTED');
  const a5 = await errorText(G.page); out('ekrandaki ileti', a5[0]); assert.equal(a5[0], tr.errors.FAMILY_INVITE_ALREADY_ACCEPTED);
  await G.shot('a5-davet-ikinci-kez'); await G.page.getByRole('link', { name: 'Ailem Paneline Git' }).click(); await G.page.waitForURL('**/family'); await alive(G, 'Ailem paneline geçildi');

  console.log('\n## D2 bildirim zili ve merkezi');
  const b0 = await G.badge(); const m1 = await analyze(K, 'd2'); const t0 = Date.now();
  out('K analizi', { status: m1.status, label: m1.body.label, riskLevel: m1.body.riskLevel, familyNotified: m1.body.familyNotified }); assert.equal(m1.body.familyNotified, true);
  await pollUntil(async () => (await G.badge()) > b0, { timeoutMs: 40000, intervalMs: 200, what: 'zil rozeti' });
  const sec = (Date.now() - t0) / 1000; const b1 = await G.badge(); out('G zil rozeti', `${b0} → ${b1}; sayfa yenilenmeden ${sec.toFixed(1)} sn sonra`); assert.ok(sec <= 32, `rozet ${sec} sn`);
  await G.page.getByTestId('notification-bell').click(); await G.page.waitForURL('**/notifications');
  const card = G.page.locator('.v-card', { hasText: tr.eventTypes.HIGH_RISK_DETECTED }).first(); await card.waitFor(); out('G listesindeki kayıt', (await card.innerText()).replace(/\s*\n\s*/g, ' | ')); await G.shot('d2-bildirim-merkezi');

  console.log('\n## D6 okundu işareti');
  await Promise.all([response(G.page, 'PATCH', '/notifications/'), card.getByRole('button', { name: 'Okundu işaretle' }).click()]);
  await pollUntil(async () => (await G.badge()) < b1, { timeoutMs: 5000, intervalMs: 100, what: 'rozet azalması' }); out('rozet', `${b1} → ${await G.badge()}`); assert.equal(await G.badge(), b1 - 1);
  await G.shot('d6-okundu'); await G.page.reload(); await G.page.locator('.v-card').first().waitFor(); await pollUntil(async () => (await G.badge()) === b1 - 1, { timeoutMs: 5000, what: 'yenileme sonrası rozet' }); out('sayfa yenilenince rozet', String(await G.badge())); await alive(G, 'bildirim merkezi');

  console.log('\n## E8 ihbar durumu bildirimi');
  const kb0 = await K.badge(); const c1 = await report(K); assert.equal(c1.status, 201); out('ihbar', `${c1.status} ${c1.body.complaintNo}`);
  await K.page.keyboard.press('Escape'); await c1.dialog.waitFor({ state: 'hidden' });
  out('advance-status', (await advanceComplaintStatus(c1.body.complaintNo)).trim()); const t1 = Date.now();

  console.log('\n## F1 ml-service kapalı (E8 eşitlemesi beklenirken)');
  const count = () => mongo('print(db.messages.countDocuments())'); const n0 = await count(); await stop('ml-service');
  const f1 = await analyze(K, 'f1'); out('yanıt', `${f1.status} ${f1.body.code}`); assert.equal(f1.status, 503); assert.equal(f1.body.code, 'ML_UNAVAILABLE');
  const f1t = await errorText(K.page); out('ekrandaki ileti', f1t[0]); assert.equal(f1t[0], tr.errors.ML_UNAVAILABLE); await K.shot('f1-ml-service-kapali'); const n1 = await count(); out('messages kayıt sayısı', `${n0} → ${n1}`); assert.equal(n1, n0);
  assert.match(await K.page.inputValue('#analyze-text'), /Ref f1$/); out('yazılan metin', 'formda duruyor'); await alive(K, 'Mesaj Kontrol');
  await start('ml-service', 'mlService'); const [retry] = await Promise.all([response(K.page, 'POST', '/messages/analyze'), K.page.getByRole('button', { name: 'Tekrar dene' }).click()]);
  out('servis açılınca "Tekrar dene"', String(retry.status())); assert.equal(retry.status(), 200); await reportButton(K.page).waitFor();

  console.log('\n## F4 link-check kapalı');
  await stop('link-check'); const f4 = await analyze(K, 'f4'); out('yanıt', { status: f4.status, links: f4.body.links.map(({ verdict, source }) => ({ verdict, source })) }); assert.equal(f4.status, 200); assert.ok(f4.body.links.every((l) => l.verdict === 'unknown' && l.source === null));
  await reportButton(K.page).waitFor(); await K.page.screenshot({ path: `${OUT}/f4-link-check-kapali.png`, fullPage: true, animations: 'disabled' }); await alive(K, 'sonuç kartı çizildi'); await start('link-check', 'linkCheck');

  console.log('\n## E8 (devam) K bildirim merkezi');
  await pollUntil(async () => (await K.badge()) > kb0, { timeoutMs: 100000, what: 'K zil rozeti' }); out('K zil rozeti', `${kb0} → ${await K.badge()}; ilerletmeden en geç ${Math.round((Date.now() - t1) / 1000)} sn sonra`);
  await K.page.getByTestId('notification-bell').click(); await K.page.waitForURL('**/notifications'); const e8 = K.page.locator('.v-card', { hasText: tr.eventTypes.COMPLAINT_STATUS_CHANGED }).first(); await e8.waitFor(); out('K listesindeki kayıt', (await e8.innerText()).replace(/\s*\n\s*/g, ' | ')); await K.shot('e8-ihbar-durumu-bildirimi');
  await G.page.goto(`${UI}/notifications`); await G.page.locator('.v-card').first().waitFor(); const gc = await G.page.locator('.v-card', { hasText: tr.eventTypes.COMPLAINT_STATUS_CHANGED }).count(); out('G listesinde aynı olay', String(gc)); assert.equal(gc, 0);

  console.log('\n## F2 complaint-soap kapalı');
  const gw = await startedAt(); const gwId = await containerId('gateway'); const m2 = await analyze(K, 'f2'); assert.equal(m2.status, 200); await stop('complaint-soap');
  const f2 = await report(K); out('yanıt', `${f2.status} ${f2.body.code}`); assert.equal(f2.status, 502); assert.equal(f2.body.code, 'COMPLAINT_SERVICE_UNAVAILABLE');
  const f2t = await errorText(f2.dialog); out('ekrandaki ileti', f2t[0]); assert.equal(f2t[0], tr.errors.COMPLAINT_SERVICE_UNAVAILABLE); await K.shot('f2-complaint-soap-kapali');
  const rec = () => mongo(`const x=db.complaints.findOne({messageId:{$in:["${m2.body.id}",ObjectId("${m2.body.id}")]}});print(JSON.stringify({id:x._id.toString(),status:x.status,ref:x.clientReferenceNo,no:x.complaintNo??null,h:x.statusHistory.map(s=>s.status)}))`);
  const r0 = await rec(); out('complaints kaydı', { status: r0.status, statusHistory: r0.h }); assert.equal(r0.status, 'failed');
  await f2.dialog.getByRole('button', { name: tr.buttons.cancel }).click(); await f2.dialog.waitFor({ state: 'hidden' }); assert.ok(await reportButton(K.page).isVisible()); out('analiz sonucu', 'ekranda duruyor');
  const m3 = await analyze(K, 'f2-yeni'); out('complaint-soap kapalıyken yeni analiz', String(m3.status)); assert.equal(m3.status, 200); await alive(K, 'Mesaj Kontrol');

  console.log('\n## F3 tekrar gönder');
  await K.page.goto(`${UI}/complaints/${r0.id}`); const again3 = K.page.getByRole('button', { name: tr.buttons.resend }); await again3.waitFor(); await K.shot('f3-1-gonderilemedi');
  await start('complaint-soap', 'complaintSoap'); assert.equal(await containerId('gateway'), gwId); assert.equal(await startedAt(), gw); out('gateway', 'yeniden başlatılmadı');
  const [re] = await Promise.all([response(K.page, 'POST', '/complaints'), again3.click()]); out('Tekrar gönder', String(re.status())); assert.ok(re.ok()); await K.page.getByText(/^CMP-\d{4}-/).first().waitFor(); await again3.waitFor({ state: 'hidden' }); await K.shot('f3-2-iletildi');
  const r1 = await rec(); out('complaints kaydı', { status: r1.status, complaintNo: r1.no, statusHistory: r1.h, ayniKayit: r1.id === r0.id }); assert.equal(r1.status, 'received'); assert.equal(r1.id, r0.id);
  const inst = await mongo(`print(JSON.stringify(db.institution_complaints.find({clientReferenceNo:"${r1.ref}"},{_id:0,complaintNo:1,status:1}).toArray()))`); out('institution_complaints', { kayit: inst.length, ...inst[0] }); assert.equal(inst.length, 1); assert.equal(inst[0].complaintNo, r1.no); await alive(K, 'ihbar detayı');
  console.log('\nSONUÇ: A5, D2, D6, E8, F1, F2, F3 ve F4 ekranda geçti');
} finally {
  for (const s of stopped) await startService(s).catch((e) => console.error(`${s} açılamadı: ${e.message}`));
  await browser.close();
}
