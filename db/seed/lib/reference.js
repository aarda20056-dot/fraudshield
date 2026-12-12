// Referans veri (K4-05, #41 madde 1): her koşuda yüklenir, --reference-only dahil.
// Hepsi tekrar çalıştırılabilir upsert'lerdir; anahtarlar init betiğindeki benzersiz indekslerdir.
'use strict';

const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { readPatternFile } = require('./patterns.js');

const REPO = path.resolve(__dirname, '../../..');
const CONVENTIONS = path.join(REPO, 'docs/api-conventions.md');
const TEMPLATE_FILE = path.join(REPO, 'services/notification/templates/notification-templates.json');
const TEMPLATE_FALLBACK = path.join(__dirname, '../data/notification-templates.fallback.json');
const EDUCATION_FILE = path.join(__dirname, '../data/education-contents.json');

// ---------- roles ----------
// Tek kaynak docs/api-conventions.md §4 tablosu. Ayrıştırma gateway/test/helpers.js
// readPermissionTable() ile aynı: | `module:action` | uçlar | ✓/– (user) | ✓/– (admin) |
function readPermissionTable(file = CONVENTIONS) {
  const roles = { user: [], admin: [] };
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    const permission = /^`([a-z]+:[a-z]+(?:-[a-z]+)*)`$/.exec(cells[1] ?? '')?.[1];
    if (!permission) continue;
    if (cells[3] === '✓') roles.user.push(permission);
    if (cells[4] === '✓') roles.admin.push(permission);
  }
  if (roles.admin.length === 0) throw new Error(`${file}: §4 izin tablosu bulunamadı`);
  return roles;
}

// ---------- settings ----------
// Anahtarlar #104'ün (gateway riskThresholds) okuduğu adlar; değerler §13.5.
const SETTINGS = [
  { _id: 'risk.mediumThreshold', value: 40, description: 'medium bandının alt sınırı' },
  { _id: 'risk.highThreshold', value: 70, description: 'high bandının alt sınırı; malicious link tabanı' },
];

// ---------- scam_categories ----------
// 3 seviye, 27 düğüm. Kalıp dosyasındaki altı categorySlug ve 'other' enums.md'deki yedi yapraktır.
// [slug, ad, üst slug]
const CATEGORY_TREE = [
  ['phishing', 'Oltalama', null],
  ['impersonation', 'Kimlik taklidi', null],
  ['financial-fraud', 'Mali dolandırıcılık', null],
  ['social-engineering', 'Sosyal mühendislik', null],
  ['other', 'Diğer', null],

  ['bank-phishing', 'Banka oltalaması', 'phishing'],
  ['link-phishing', 'Bağlantı ile oltalama', 'phishing'],
  ['public-institution', 'Kamu kurumu taklidi', 'impersonation'],
  ['company-impersonation', 'Şirket taklidi', 'impersonation'],
  ['fake-prize', 'Sahte ödül ve kampanya', 'financial-fraud'],
  ['payment-scam', 'Ödeme dolandırıcılığı', 'financial-fraud'],
  ['investment-scam', 'Yatırım dolandırıcılığı', 'financial-fraud'],
  ['pressure-tactics', 'Baskı ve aciliyet', 'social-engineering'],
  ['relative-scam', 'Yakın taklidi', 'social-engineering'],

  ['credential-request', 'Şifre / kimlik isteme', 'bank-phishing'],
  ['card-info-request', 'Kart bilgisi isteme', 'bank-phishing'],
  ['suspicious-link', 'Şüpheli bağlantı', 'link-phishing'],
  ['fake-login-page', 'Sahte giriş sayfası', 'link-phishing'],
  ['institution-impersonation', 'Kurum taklidi', 'public-institution'],
  ['fake-tax-debt', 'Sahte vergi / borç bildirimi', 'public-institution'],
  ['cargo-scam', 'Sahte kargo bildirimi', 'company-impersonation'],
  ['prize-reward', 'Ödül / hediye vaadi', 'fake-prize'],
  ['money-transfer', 'Para transferi isteme', 'payment-scam'],
  ['fake-invoice', 'Sahte fatura', 'payment-scam'],
  ['crypto-scam', 'Kripto yatırım dolandırıcılığı', 'investment-scam'],
  ['urgency', 'Aciliyet baskısı', 'pressure-tactics'],
  ['relative-money-request', 'Yakın adına para isteme', 'relative-scam'],
];

/** [{slug, name, parentSlug, ancestors[], level}] kökten yaprağa sıralı. */
function categoryNodes() {
  const bySlug = new Map();
  for (const [slug, name, parentSlug] of CATEGORY_TREE) {
    const parent = parentSlug ? bySlug.get(parentSlug) : null;
    if (parentSlug && !parent) throw new Error(`kategori ${slug}: üst kategori ${parentSlug} önce gelmeli`);
    bySlug.set(slug, {
      slug, name, parentSlug,
      ancestors: parent ? [...parent.ancestors, parent.slug] : [],
      level: parent ? parent.level + 1 : 1,
    });
  }
  return [...bySlug.values()];
}

// ---------- blacklisted_domains ----------
// eTLD+1 alan adı (#105), source 'seed', expiresAt ve urlHash YOK (TTL seed kaydını silmez).
// Hepsi .example / .test uzantılı (RFC 2606), gerçek bir siteye karşılık gelmez.
const BLACKLIST = [
  ['guvenli-giris.example', 'Sahte banka giriş sayfası'],
  ['hesap-dogrula.example', 'Kimlik bilgisi toplayan sayfa'],
  ['e-devlet-borc.example', 'Kamu kurumu taklidi, sahte borç sorgusu'],
  ['vergi-iade.example', 'Sahte vergi iadesi'],
  ['hizli-teslimat.test', 'Sahte kargo ücreti ödeme sayfası'],
  ['kargo-takip.test', 'Sahte kargo takip sayfası'],
  ['odul-kazandiniz.example', 'Sahte ödül kampanyası'],
  ['hediye-cekiniz.test', 'Sahte hediye çeki'],
  ['kripto-kazanc.example', 'Sahte yatırım platformu'],
  ['iade-merkezi.test', 'Sahte iade formu'],
  ['sifre-yenile.example', 'Şifre yenileme taklidi'],
  ['fatura-ode.test', 'Sahte fatura ödeme sayfası'],
  ['icra-dosyasi.example', 'Sahte icra bildirimi'],
  ['kampanya-onay.test', 'Sahte kampanya onayı'],
  ['mobil-bankacilik.example', 'Mobil bankacılık taklidi'],
].map(([domain, note]) => ({ domain, source: 'seed', isActive: true, note }));

// ---------- notification_templates ----------
// Metinler Kişi 3'ün: services/notification/templates/notification-templates.json (#117).
// O dosya henüz ana dalda değilse #117'deki metnin birebir kopyası (data/) kullanılır;
// #117 birleşince kopya silinir (test, iki dosya birlikte varsa aynı olduklarını denetler).
function readNotificationTemplates() {
  const source = existsSync(TEMPLATE_FILE) ? TEMPLATE_FILE : TEMPLATE_FALLBACK;
  const templates = JSON.parse(readFileSync(source, 'utf8'));
  return { source: path.relative(REPO, source).split(path.sep).join('/'), templates };
}

function readEducationContents() {
  return JSON.parse(readFileSync(EDUCATION_FILE, 'utf8'));
}

// ---------- demo hesapları ----------
// Her koşuda (--reference-only dahil) oluşur. İkisi hiçbir family_groups kaydının üyesi değildir:
// demo "aile daveti → kabul" adımıyla başlar (#41 madde 3).
const DEMO_PASSWORD = 'Demo1234!';
const DEMO_ACCOUNTS = [
  { key: 'protected', email: 'demo.korunan@example.com', fullName: 'Ayşe Demo', role: 'user' },
  { key: 'guardian', email: 'demo.yakin@example.com', fullName: 'Mehmet Demo', role: 'user' },
  { key: 'admin', email: 'demo.admin@example.com', fullName: 'Admin Demo', role: 'admin' },
];

module.exports = {
  REPO,
  readPermissionTable,
  SETTINGS,
  CATEGORY_TREE,
  categoryNodes,
  BLACKLIST,
  readNotificationTemplates,
  readEducationContents,
  readPatternFile,
  DEMO_PASSWORD,
  DEMO_ACCOUNTS,
  TEMPLATE_FILE,
  TEMPLATE_FALLBACK,
};
