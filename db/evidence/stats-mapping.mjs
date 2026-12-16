// K4-10 grafik eşleşmesi (#46): ekranın aldığı yanıt = uç yanıtı = mongosh çıktısı.
// db/evidence/10-stats-mapping.sh çağırır (mongosh çıktısını önce OUT/mongosh/ altına yazar).
// Ortam: OUT, API (http://localhost:8080/api/v1), UI (http://localhost:5173),
// ADMIN_EMAIL (demo.admin@example.com), ADMIN_PASSWORD (db/seed/README.md).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';

const OUT = process.env.OUT || 'docs/evidence/mongo/10-stats-mapping';
const API = process.env.API || 'http://localhost:8080/api/v1';
const UI = process.env.UI || 'http://localhost:5173';
const EMAIL = process.env.ADMIN_EMAIL || 'demo.admin@example.com';
const PASSWORD = process.env.ADMIN_PASSWORD;
if (!PASSWORD) throw new Error('ADMIN_PASSWORD gerekli');

// Ekrandaki bileşen ↔ uç (docs/nosql/stats-mapping.md tablosuyla aynı sıra).
const CHARTS = [
  { name: 'summary', component: 'SummaryTiles.vue', testid: 'chart-summary-tiles', toggle: 'summary-table-toggle' },
  { name: 'weekly-by-category', component: 'WeeklyByCategoryChart.vue', testid: 'chart-weekly-category', toggle: 'weekly-table-toggle' },
  { name: 'top-reported-numbers', component: 'TopReportedNumbersChart.vue', testid: 'chart-top-numbers', toggle: 'numbers-table-toggle' },
  { name: 'malicious-domains', component: 'MaliciousDomainsChart.vue', testid: 'chart-malicious-domains', toggle: 'domains-table-toggle' },
];
for (const dir of ['api', 'ui', 'screens']) mkdirSync(path.join(OUT, dir), { recursive: true });
const writeJson = (file, body) => writeFileSync(path.join(OUT, file), `${JSON.stringify(body, null, 2)}\n`);

// 1) Uç yanıtları (admin belirteciyle): weeks=8&limit=10 ve parametresiz.
const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (!login.ok) throw new Error(`API girişi başarısız: HTTP ${login.status}`);
const { accessToken } = await login.json();
const api = {};
const defaultsSame = {};
for (const { name } of CHARTS) {
  const get = async (query) => {
    const res = await fetch(`${API}/stats/${name}${query}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (res.status !== 200) throw new Error(`GET /stats/${name}${query}: HTTP ${res.status}`);
    return res.json();
  };
  api[name] = await get('?weeks=8&limit=10');
  defaultsSame[name] = isDeepStrictEqual(api[name], await get(''));
  writeJson(`api/stats-${name}.json`, api[name]);
}

// 2) Ön yüz: admin girişi, /admin/stats; ön yüzün aldığı yanıtlar ağdan yakalanır.
// BROWSER_CHANNEL=chrome (ya da msedge): playwright tarayıcısı indirmeden kurulu tarayıcı kullanılır.
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'tr-TR' });
const ui = {};
page.on('response', async (res) => {
  const match = res.url().match(/\/stats\/([a-z-]+)(\?|$)/);
  if (match && res.request().method() === 'GET' && res.status() === 200) {
    ui[match[1]] = { url: res.url(), body: await res.json() };
  }
});
await page.goto(`${UI}/login`);
await page.fill('#login-email', EMAIL);
await page.fill('#login-password', PASSWORD);
await page.click('button[type=submit]');
await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
await page.goto(`${UI}/admin/stats`);
await page.waitForLoadState('networkidle');
for (const { testid } of CHARTS) await page.getByTestId(testid).locator('canvas, table, .v-row').first().waitFor();
await page.waitForTimeout(1500); // Chart.js animasyonu bitsin
await page.screenshot({ path: path.join(OUT, 'screens/00-admin-stats.png'), fullPage: true });

const screenText = [];
for (const [i, { name, testid, toggle }] of CHARTS.entries()) {
  const card = page.getByTestId(testid);
  const n = String(i + 1).padStart(2, '0');
  await card.screenshot({ path: path.join(OUT, `screens/${n}-${name}-grafik.png`) });
  // Ekrandaki değerler: bileşenin "Tablo olarak göster" görünümü.
  await page.getByTestId(toggle).locator('input').check();
  await page.waitForTimeout(300);
  await card.screenshot({ path: path.join(OUT, `screens/${n}-${name}-tablo.png`) });
  screenText.push(`## ${name}\n\n${(await card.innerText()).trim()}\n`);
}
writeFileSync(path.join(OUT, 'screens/ekrandaki-degerler.txt'), screenText.join('\n'));
await browser.close();
for (const [name, { url, body }] of Object.entries(ui)) writeJson(`ui/stats-${name}.json`, { url, body });

// 3) Karşılaştırma.
const rows = [];
let bad = 0;
for (const { name, component } of CHARTS) {
  const mongo = JSON.parse(readFileSync(path.join(OUT, `mongosh/stats-${name}.json`), 'utf8'));
  const uiSame = ui[name] !== undefined && isDeepStrictEqual(ui[name].body, api[name]);
  const mongoSame = isDeepStrictEqual(api[name], mongo);
  if (!uiSame || !mongoSame || !defaultsSame[name]) bad += 1;
  const mark = (ok) => (ok ? 'aynı' : '**FARKLI**');
  rows.push(`| \`${component}\` | \`GET /stats/${name}\` | ${mark(uiSame)} | ${mark(mongoSame)} | ${mark(defaultsSame[name])} | [grafik](screens/${String(rows.length + 1).padStart(2, '0')}-${name}-grafik.png) · [tablo](screens/${String(rows.length + 1).padStart(2, '0')}-${name}-tablo.png) |`);
}
const report = [
  '# Grafik ↔ uç ↔ pipeline eşleşmesi (K4-10, #46)',
  '',
  `Koşu: ${new Date().toISOString()} · \`weeks=8\`, \`limit=10\` · tam seed · \`VITE_USE_MOCKS=false\` · betik: \`db/evidence/10-stats-mapping.sh\``,
  '',
  '| Ekrandaki bileşen | Uç | Ekranın aldığı yanıt = uç yanıtı | Uç yanıtı = mongosh çıktısı | Parametresiz = `weeks=8&limit=10` | Ekran |',
  '|---|---|---|---|---|---|',
  ...rows,
  '',
  'Dosyalar: `mongosh/` (stats.mongosh.js çıktısı), `api/` (uç yanıtları), `ui/` (ön yüzün ağdan aldığı yanıtlar), `screens/` (tam ekran, her bileşenin grafik ve tablo görünümü, `ekrandaki-degerler.txt`).',
  '',
  'Sayfadaki "Sahte kip etkin" rozeti sınıflandırıcının `MODEL_BACKEND=stub` kipini gösterir; istatistikler gateway üzerinden veritabanından gelir.',
  '',
  bad ? `SONUÇ: ${bad} uçta fark var` : 'SONUÇ: 4/4 eşleşiyor',
  '',
].join('\n');
writeFileSync(path.join(OUT, 'README.md'), report);
process.stdout.write(`${report}\n`);
if (bad) process.exit(1);
