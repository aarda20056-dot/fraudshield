// K5-12 (#60) ekran görüntüleri ve K5-08 (#56) sözleşme denetimi: gerçek servislerle bütün ekranları dolaşır.
//   - docs/screenshots/*.png dosyalarını yazar (masaüstü 1280 px, mobil 375 px)
//   - tarayıcının gateway'den aldığı her JSON yanıtını contracts/openapi/gateway.yaml şemasıyla karşılaştırır
//   - service worker yanıtını, sayfa hatasını ve gateway dışına giden isteği sayar
// Yığın: docker-compose.demo.yml ile real / live, VITE_USE_MOCKS=false, tam seed. Hesaplar koşuda açılır.
// Depo kökünden: node docs/screenshots/capture.mjs   (npm ci gerekir)
// Ortam: UI, E2E_GATEWAY_URL, E2E_MAILPIT_URL, E2E_COMPOSE_PROJECT, PLAYWRIGHT_MODULE, BROWSER_CHANNEL, OUT
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = (f) => import(pathToFileURL(`${process.cwd()}/${f}`));
const { api, expectStatus, health } = await root('tests/e2e/lib/http.mjs');
const { waitForInviteToken } = await root('tests/e2e/lib/mailpit.mjs');
const { advanceComplaintStatus } = await root('tests/e2e/lib/docker.mjs');
const { GATEWAY_URL } = await root('tests/e2e/lib/config.mjs');
const require = createRequire(`${process.cwd()}/package.json`);
const yaml = require('js-yaml');
// Kökteki ajv 6, OpenAPI 3.0'ın nullable alanını tanımaz; gateway'in doğrulayıcısının kullandığı ajv 8 gerekir.
const Ajv8 = createRequire(require.resolve('express-openapi-validator'))('ajv'); const Ajv = Ajv8.default ?? Ajv8;
const pw = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE) : 'playwright');
const { chromium } = pw.default ?? pw;
const UI = process.env.UI ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

// --- Sözleşme denetimi -----------------------------------------------------
const spec = yaml.load(readFileSync('contracts/openapi/gateway.yaml', 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false, logger: false });
ajv.addSchema(spec, 'spec');
const esc = (s) => s.replaceAll('~', '~0').replaceAll('/', '~1').replaceAll('{', '%7B').replaceAll('}', '%7D');
const routes = Object.entries(spec.paths).map(([path, item]) => ({ path, item, re: new RegExp(`^/api/v1${path.replace(/\{\w+\}/g, '[^/]+')}$`) }))
  .sort((a, b) => (a.path.match(/\{/g)?.length ?? 0) - (b.path.match(/\{/g)?.length ?? 0));
const seen = new Map(); // "GET /x 200" → { count, errors:Set }
const outside = new Set(); let workerResponses = 0; const pageErrors = [];

async function record(res) {
  const url = new URL(res.url());
  if (url.origin === new URL(UI).origin) { if (res.fromServiceWorker()) workerResponses += 1; return; }
  if (url.port !== GATEWAY_URL.port) { outside.add(url.origin); return; }
  if (res.fromServiceWorker()) workerResponses += 1;
  if (!url.pathname.startsWith('/api/v1/') || res.request().method() === 'OPTIONS') return;
  const method = res.request().method(); const route = routes.find((r) => r.re.test(url.pathname) && r.item[method.toLowerCase()]);
  const key = `${method} ${route?.path ?? url.pathname} ${res.status()}`;
  const row = seen.get(key) ?? { count: 0, errors: new Set() }; seen.set(key, row); row.count += 1;
  if (!route) { row.errors.add('sözleşmede böyle bir uç yok'); return; }
  let r = route.item[method.toLowerCase()].responses[String(res.status())];
  if (!r) { row.errors.add('sözleşmede bu durum kodu yok'); return; }
  let ref = `spec#/paths/${esc(route.path)}/${method.toLowerCase()}/responses/${res.status()}`;
  if (r.$ref) { ref = `spec${r.$ref}`; r = r.$ref.slice(2).split('/').reduce((o, k) => o[k], spec); }
  if (!r.content?.['application/json']) return;
  const validate = ajv.compile({ $ref: `${ref}/content/application~1json/schema` });
  const body = await res.json().catch(() => null);
  if (!validate(body)) for (const e of validate.errors) row.errors.add(`${e.instancePath || '/'} ${e.message}`);
}

// --- Tarayıcı --------------------------------------------------------------
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
const pending = [];
async function open({ mobile = false, theme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', reducedMotion: 'reduce' });
  await context.addInitScript((t) => localStorage.setItem('fs_theme', t), theme);
  const page = await context.newPage();
  page.on('response', (r) => pending.push(record(r).catch((e) => pageErrors.push(`denetim: ${e.message}`))));
  page.on('pageerror', (e) => pageErrors.push(e.message));
  return page;
}
const shots = [];
async function shot(page, name, { full = true } = {}) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.locator('.v-skeleton-loader').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  // Yapışkan çubuklar uzun görüntünün ortasına düşmesin: pencere sayfanın boyuna getirilir.
  const size = page.viewportSize();
  if (full) { await page.evaluate(() => window.scrollTo(0, 0)); await page.setViewportSize({ width: size.width, height: Math.max(size.height, await page.evaluate(() => document.documentElement.scrollHeight)) }); }
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' });
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  if (full) await page.setViewportSize(size);
  const badge = (await page.getByText('Canlı kip', { exact: false }).count()) > 0;
  shots.push({ name, badge, overflow: width[0] > width[1] }); console.log(`görüntü ${name}`);
}
const go = (page, path) => page.goto(`${UI}${path}`);
const wait = (page, method, part) => page.waitForResponse((r) => r.request().method() === method && r.url().includes(part), { timeout: 30000 });
async function login(page, { email, password }) {
  await go(page, '/login'); await page.fill('#login-email', email); await page.fill('#login-password', password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
}
async function analyze(page, text, sender) {
  await go(page, '/analyze'); await page.fill('#analyze-text', text); await page.fill('#analyze-sender', sender);
  const [res] = await Promise.all([wait(page, 'POST', '/messages/analyze'), page.locator('form button[type=submit]').click()]);
  assert.equal(res.status(), 200); await page.locator('.fs-tech-title').waitFor(); return res.json();
}

const h = (await health()).body;
console.log(`# Ekran turu ve sözleşme denetimi · ${new Date().toISOString()}`);
console.log('health', JSON.stringify({ status: h.status, modes: h.modes, modelVersion: h.modelVersion, services: h.services }));
assert.deepEqual(h.modes, { modelBackend: 'real', safeBrowsingMode: 'live' });

const M_SAFE = 'Paketiniz teslim edilemedi, adresinizi dogrulayin: http://testsafebrowsing.appspot.com/s/phishing.html';
const account = (label, fullName) => ({ email: `tur-${label}-${randomUUID().slice(0, 8)}@example.com`, password: `Tur-${randomUUID()}`, fullName });
const K = account('korunan', 'Ayşe Deneme'); const G = account('yakin', 'Mehmet Deneme');

try {
  // Karşılama, kayıt, giriş
  const k = await open(); await go(k, '/'); await shot(k, '01-landing', { full: false });
  await go(k, '/register'); await k.fill('#reg-fullname', K.fullName); await k.fill('#reg-email', K.email); await k.fill('#reg-password', K.password); await k.fill('#reg-password-confirm', K.password);
  await shot(k, '02-register');
  const [reg] = await Promise.all([wait(k, 'POST', '/auth/register'), k.click('button[type=submit]')]); assert.equal(reg.status(), 201);
  await k.waitForLoadState('networkidle'); await k.evaluate(() => { localStorage.removeItem('fs_access_token'); localStorage.removeItem('fs_refresh_token'); });
  await go(k, '/login'); await shot(k, '03-login'); await login(k, K);
  expectStatus(await api('POST', '/auth/register', { body: G }), 201, 'kayıt');

  // Aile daveti: gönder, Mailpit bağlantısı, kabul
  await go(k, '/family'); await k.getByLabel('Grup Adı').fill('Deneme Ailesi'); await k.getByRole('button', { name: 'Grubu Oluştur' }).click();
  await k.getByLabel('Yakınınızın E-posta Adresi').fill(G.email);
  const [inv] = await Promise.all([wait(k, 'POST', '/invites'), k.getByRole('button', { name: 'Davet Gönder' }).click()]); assert.equal(inv.status(), 201);
  await shot(k, '04-family-invite-sent');
  const { token } = await waitForInviteToken(G.email);
  const g = await open(); await login(g, G); await go(g, `/family/invites/${token}`); await shot(g, '05-family-invite');
  const [acc] = await Promise.all([wait(g, 'POST', '/accept'), g.getByRole('button', { name: 'Daveti kabul et' }).click()]); assert.equal(acc.status(), 200);
  const mine = expectStatus(await api('POST', '/auth/login', { body: { email: G.email, password: G.password } }), 200, 'giriş');
  const groups = expectStatus(await api('GET', '/family-groups/mine', { token: mine.accessToken }), 200, 'grup');
  assert.match(JSON.stringify(groups), /"role":"guardian"/); console.log('davet: e-postadaki bağlantı /family/invites/:token açtı, kabul eden hesap guardian');

  // Analiz
  await go(k, '/analyze'); await shot(k, '06-analyze-empty');
  const high = await analyze(k, M_SAFE, '+905550000123');
  console.log('analiz', JSON.stringify({ label: high.label, riskLevel: high.riskLevel, links: high.links.map(({ verdict, source }) => ({ verdict, source })), familyNotified: high.familyNotified, modelVersion: high.modelVersion }));
  assert.equal(high.riskLevel, 'high'); await shot(k, '07-analyze-result-high');
  await k.locator('.fs-tech-title').click(); await shot(k, '08-analyze-technical-detail');

  // İhbar
  await k.getByRole('button', { name: 'İhbar et', exact: true }).first().click(); const dialog = k.getByRole('dialog'); await dialog.waitFor(); await shot(k, '09-complaint-confirm', { full: false });
  await dialog.getByRole('checkbox').check();
  const [cr] = await Promise.all([wait(k, 'POST', '/complaints'), dialog.getByRole('button', { name: 'İhbar et', exact: true }).click()]); assert.equal(cr.status(), 201);
  const complaint = await cr.json(); await dialog.getByText(complaint.complaintNo).waitFor(); await shot(k, '10-complaint-created', { full: false });
  console.log('ilerletme', (await advanceComplaintStatus(complaint.complaintNo)).trim());
  await analyze(k, 'MODAEVI: Hafta sonuna özel tüm ürünlerde %40 indirim! Kampanya pazar akşamına kadar geçerlidir. Ret için RET yazıp 3344e gönderin.', 'MODAEVI'); await shot(k, '11-analyze-result-advertisement');
  await analyze(k, 'Anne akşam yemeğe geliyorum, ekmek alayım mı?', '+905320000456'); await shot(k, '12-analyze-result-normal');

  // Geçmiş ve geri bildirim
  await go(k, '/history'); await shot(k, '13-history'); await go(k, `/history/${high.id}`); await shot(k, '14-history-detail');

  // Aile üyesinin gördükleri
  await go(g, '/family'); await shot(g, '15-family-alerts');
  await go(g, '/notifications'); await shot(g, '16-notifications-guardian');

  // Kalanlar birbirinden bağımsız: ayrı sekmelerde aynı anda koşar.
  const signedIn = async (user, options) => { const page = await open(options); await login(page, user); return page; };
  const demo = JSON.parse(readFileSync('db/seed/data/demo-accounts.json', 'utf8')).accounts.find((x) => x.key === 'admin');
  await Promise.all([
    (async () => { // İhbar durumu: eşitleme işi 60 sn'de bir çalışır
      const until = Date.now() + 100000;
      for (;;) {
        const { status } = await (async () => { const [r] = await Promise.all([wait(k, 'GET', `/api/v1/complaints/${complaint.id}`), go(k, `/complaints/${complaint.id}`)]); return r.json(); })();
        if (status === 'in_review') break;
        assert.ok(Date.now() < until, `ihbar durumu eşitlenmedi: ${status}`); await k.waitForTimeout(3000);
      }
      console.log('eşitleme: ihbar in_review');
      await shot(k, '17-complaint-detail'); await k.locator('.fs-tech-title').click(); await shot(k, '18-complaint-soap-envelope');
      await go(k, '/complaints'); await shot(k, '19-complaints'); await go(k, '/notifications'); await shot(k, '20-notifications-owner');
    })(),
    (async () => { // Eğitim ve ayarlar
      const p = await signedIn(K); await go(p, '/education'); const card = p.getByTestId('education-card').first(); await card.waitFor(); await shot(p, '21-education');
      const href = await card.evaluate((el) => (el.closest('a') ?? el.querySelector('a')).getAttribute('href'));
      await go(p, href); await shot(p, '22-education-detail'); await go(p, '/settings'); await shot(p, '23-settings');
    })(),
    (async () => { // Yönetici (seed'deki demo hesabı; yalnız okur)
      const a = await signedIn({ email: demo.email, password: demo.secret });
      await go(a, '/admin/stats'); await a.locator('canvas, svg').first().waitFor(); await a.waitForTimeout(2500); await shot(a, '24-admin-stats');
      await go(a, '/admin/feedback'); await a.getByTestId('feedback-item-card').first().waitFor(); await shot(a, '25-admin-feedback', { full: false });
      await go(a, '/admin/settings'); await a.getByTestId('input-high-threshold').waitFor(); await shot(a, '26-admin-settings');
    })(),
    (async () => { // Mobil, koyu tema
      const m = await open({ mobile: true, theme: 'dark' }); await go(m, '/login'); await shot(m, 'm01-login'); await login(m, K);
      await go(m, '/analyze'); await shot(m, 'm02-analyze-empty'); await analyze(m, M_SAFE, '+905550000123'); await shot(m, 'm03-analyze-result-high');
      await go(m, '/history'); await shot(m, 'm04-history'); await go(m, '/family'); await shot(m, 'm05-family'); await go(m, '/notifications'); await shot(m, 'm06-notifications');
    })(),
  ]);

  // Ekran akışında geçmeyen uçlar: aynı tarayıcıdan, ön yüzün servis modüllerindeki yol ve gövdelerle.
  const call = (page, method, path, body) => page.evaluate(async ([base, m, u, b]) => {
    const r = await fetch(`${base}/api/v1${u}`, { method: m, headers: { 'content-type': 'application/json', authorization: `Bearer ${localStorage.getItem('fs_access_token')}` }, body: b && JSON.stringify(b) });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, [GATEWAY_URL.origin, method, path, body]);
  const ok = async (page, status, ...args) => { const r = await call(page, ...args); assert.equal(r.status, status, `${args[0]} ${args[1]}: ${r.status} ${r.body?.code ?? ''}`); return r.body; };
  await ok(k, 201, 'POST', `/messages/${high.id}/feedback`, { isCorrect: true });
  await ok(k, 200, 'PATCH', '/users/me', { fullName: K.fullName });
  const prefs = await ok(k, 200, 'GET', '/users/me/notification-preferences'); await ok(k, 200, 'PUT', '/users/me/notification-preferences', prefs);
  const notes = await ok(k, 200, 'GET', '/notifications'); await ok(k, 200, 'PATCH', `/notifications/${notes.items[0].id}/read`); await ok(k, 200, 'POST', '/notifications/read-all');
  const a2 = await signedIn({ email: demo.email, password: demo.secret });
  const queue = await ok(a2, 200, 'GET', '/admin/feedback?status=pending'); await ok(a2, 200, 'PATCH', `/admin/feedback/${queue.items[0].id}`, { status: 'approved' });
  await ok(a2, 200, 'PUT', '/admin/settings', JSON.parse(JSON.stringify(await ok(a2, 200, 'GET', '/admin/settings'))));
  const group = (await ok(k, 200, 'GET', '/family-groups/mine')).items[0]; const guardian = group.members.find((x) => x.role === 'guardian');
  const removed = await call(k, 'DELETE', `/family-groups/${group.id}/members/${guardian.userId}`); assert.ok(removed.status < 300, `üye çıkarma ${removed.status}`);
  const refreshToken = await k.evaluate(() => localStorage.getItem('fs_refresh_token')); const renewed = await ok(k, 200, 'POST', '/auth/refresh', { refreshToken });
  const out = await call(k, 'POST', '/auth/logout', { refreshToken: renewed.refreshToken }); assert.ok(out.status < 300, `çıkış ${out.status}`);
} finally {
  await Promise.all(pending); await browser.close();
}

console.log('\n## Uç ↔ sözleşme (tarayıcının aldığı yanıtlar)');
let differences = 0;
for (const [key, { count, errors }] of [...seen].sort(([a], [b]) => a.localeCompare(b))) { differences += errors.size; console.log(`${errors.size ? 'FARK' : 'uyumlu'}  ${key}  ×${count}${errors.size ? `\n        ${[...errors].slice(0, 8).join('\n        ')}` : ''}`); }
const allOps = routes.flatMap((r) => Object.keys(r.item).filter((m) => ['get', 'post', 'put', 'patch', 'delete'].includes(m)).map((m) => `${m.toUpperCase()} ${r.path}`));
const missing = allOps.filter((op) => ![...seen.keys()].some((x) => x.startsWith(`${op} `)));
console.log(`\nsözleşmedeki uç: ${allOps.length}, denenmeyen: ${missing.length ? missing.join(', ') : 0}`);
console.log(`farklı uç/durum: ${seen.size}, şema farkı: ${differences}`);
console.log(`service worker yanıtı: ${workerResponses}`);
console.log(`gateway dışına giden istek: ${outside.size ? [...outside].join(', ') : 0}`);
console.log(`sayfa hatası: ${pageErrors.length}${pageErrors.length ? ` ${JSON.stringify(pageErrors.slice(0, 5))}` : ''}`);
console.log(`yatay taşma: ${shots.filter((s) => s.overflow).map((s) => s.name).join(', ') || 0}`);
console.log(`"Canlı kip" rozeti olmayan görüntüler: ${shots.filter((s) => !s.badge).map((s) => s.name).join(', ')}`);
console.log(`görüntü: ${shots.length}`);
