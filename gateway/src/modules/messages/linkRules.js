// Address rules: Safe Browsing only knows reported addresses, so a new scam address passes it.
// These rules look at the address itself. Nothing is opened or resolved.
import { domainToUnicode } from 'node:url';

// `pattern` runs on each word of a host label and on the label without hyphens ("ziraat-bankasi").
// `weak` names are ordinary words too, so they count only next to a bait word ("ziraat-giris").
const BRANDS = [
  { title: 'Ziraat Bankası', pattern: /ziraatbank|ziraatkatilim/, weak: /^ziraat/, domains: ['ziraatbank.com.tr', 'ziraatkatilim.com.tr', 'ziraatbank.com', 'ziraatbank.de'] },
  { title: 'Garanti BBVA', pattern: /garantibb?va|garantibank/, domains: ['garantibbva.com.tr', 'garantibbva.com', 'garanti.com.tr', 'garantibbva.ro'] },
  { title: 'İş Bankası', pattern: /^isbank/, domains: ['isbank.com.tr', 'isbank.de'] },
  { title: 'Akbank', pattern: /^akbank/, domains: ['akbank.com', 'akbank.com.tr', 'akbanksanat.com'] },
  { title: 'Yapı Kredi', pattern: /yapikredi/, domains: ['yapikredi.com.tr', 'yapikrediyayinlari.com.tr'] },
  { title: 'VakıfBank', pattern: /vakifbank/, domains: ['vakifbank.com.tr'] },
  { title: 'Halkbank', pattern: /halkbank/, domains: ['halkbank.com.tr'] },
  { title: 'DenizBank', pattern: /denizbank/, domains: ['denizbank.com', 'denizbank.com.tr'] },
  { title: 'QNB', pattern: /^(?:qnb|finansbank)/, domains: ['qnb.com.tr', 'qnb.com', 'qnbfinansbank.com', 'finansbank.com.tr'] },
  { title: 'Kuveyt Türk', pattern: /kuveytturk/, domains: ['kuveytturk.com.tr'] },
  { title: 'Papara', pattern: /^papara(?!zz)/, domains: ['papara.com'] },
  { title: 'e-Devlet', pattern: /edevlet|turkiyegov/, domains: ['turkiye.gov.tr'] },
  { title: 'PTT', pattern: /^ptt($|kargo|avm)/, domains: ['ptt.gov.tr', 'pttavm.com'] },
  { title: 'Yurtiçi Kargo', pattern: /yurticikargo/, domains: ['yurticikargo.com'] },
  { title: 'Aras Kargo', pattern: /^araskargo/, domains: ['araskargo.com.tr'] },
  { title: 'MNG Kargo', pattern: /mngkargo/, domains: ['mngkargo.com.tr'] },
  { title: 'Sürat Kargo', pattern: /suratkargo/, domains: ['suratkargo.com.tr'] },
  { title: 'Trendyol', pattern: /trendyol/, domains: ['trendyol.com', 'trendyolexpress.com', 'trendyolgroup.com', 'ty.gl'] },
  { title: 'Hepsiburada', pattern: /hepsiburada/, domains: ['hepsiburada.com', 'hepsiburada.net'] },
  { title: 'Sahibinden', weak: /sahibinden/, domains: ['sahibinden.com'] },
  { title: 'Turkcell', pattern: /turkcell/, domains: ['turkcell.com.tr'] },
  { title: 'Türk Telekom', pattern: /turktelekom/, domains: ['turktelekom.com.tr'] },
];

// Registration under these is limited to institutions.
const RESTRICTED = ['gov.tr', 'edu.tr', 'k12.tr', 'pol.tr', 'tsk.tr', 'bel.tr'];
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'gov', 'edu', 'k12', 'pol', 'tsk', 'bel', 'gen', 'web', 'info', 'biz', 'co', 'ac', 'av', 'dr', 'name', 'tv']);

const SHORTENERS = [
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'v.gd', 'cutt.ly', 'ow.ly', 'rb.gy', 'shorturl.at', 't.ly',
  'rebrand.ly', 'buff.ly', 's.id', 'tiny.cc', 'bl.ink', 'kisa.link',
];

// Words scam pages put next to a brand name.
const BAIT_WORDS = [
  'guvenli', 'giris', 'iade', 'odeme', 'onay', 'dogrula', 'kampanya', 'odul', 'hediye', 'destek', 'musteri',
  'aidat', 'basvuru', 'kredi', 'kart', 'kargo', 'takip', 'sube', 'bloke', 'aktivasyon', 'guncelle', 'indirim',
  'puan', 'cekilis', 'login', 'secure', 'verify', 'account', 'online', 'mobil',
];

const BETTING_BRANDS = [
  'mostbet', '1xbet', 'bets10', 'mobilbahis', 'betboo', 'superbetin', 'betpas', 'tipobet', 'matbet', 'jojobet',
  'holiganbet', 'marsbahis', 'onwin', 'sahabet', 'grandpashabet', 'betturkey', 'betsat', 'betebet', 'casibom',
  'bahsegel', 'bahigo', 'betano', 'bet365', 'betwinner', 'melbet', '22bet', 'parimatch', 'pinupcasino', 'vdcasino',
];
// What may follow the brand: "mostbet123", "mostbet-giris", "mostbetguncel".
const AFTER_BETTING_BRAND = /^(?:$|[\d-]|giris|guncel|tr|casino)/;
const BETTING_WORDS = /casino|bahis|(^|-)poker(-|$)|(^|-)bet\d/;
const BET_ENDING = /[a-z]{2}bet(-|$)/;
// Ordinary words and names that end in "bet": "sohbet.example" is not a betting site.
const BET_WORDS = /(sohbet|muhabbet|rekabet|isabet|nobet|gurbet|diyabet|tibet|alfabet|alphabet|rutubet|serbet|icabet|kitabet|nisbet|garabet|hitabet|akibet|elizabet)(-|$)/;

const TURKISH = { ı: 'i', İ: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c' };
// Cyrillic and Greek letters that look like Latin ones.
const LOOKALIKES = {
  а: 'a', в: 'b', с: 'c', е: 'e', ԁ: 'd', һ: 'h', і: 'i', ј: 'j', к: 'k', ӏ: 'l', м: 'm', о: 'o', р: 'p', ԛ: 'q', г: 'r', ѕ: 's', т: 't', у: 'y', х: 'x', ѵ: 'v', ԝ: 'w',
  α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
};
const DIGITS = { 0: 'o', 3: 'e', 4: 'a', 5: 's' };

const isUnder = (host, domain) => host === domain || host.endsWith('.' + domain);
const replaceAll = (text, map) => text.replace(/./gu, (char) => map[char] ?? char);

/** "hxxp://site[.]com" → "http://site.com": written this way so that filters and people miss the address. */
export function undisguise(text) {
  return text
    .replace(/\bhxxp(s?):\/\//gi, 'http$1://')
    .replace(/(?<=[\p{L}\p{N}])(?:\[(?:\.|dot)\]|\((?:\.|dot)\)|\{(?:\.|dot)\})(?=[\p{L}\p{N}])/giu, '.');
}

/** "giris.site.com.tr" → { name: "site", sub: "giris", ending: "com.tr" } */
function splitHost(host) {
  const labels = host.split('.');
  const suffix = labels.length > 2 && labels.at(-1).length === 2 && SECOND_LEVEL.has(labels.at(-2)) ? 2 : 1;
  return { name: labels.at(-suffix - 1) ?? host, sub: labels.slice(0, -suffix - 1).join('.'), ending: labels.slice(-suffix).join('.') };
}

function hasBrand(label, pattern) {
  return Boolean(pattern) && [...label.split(/[-.]/), label.replace(/[-.]/g, '')].some((word) => pattern.test(word));
}

function isOfficial(host) {
  return RESTRICTED.some((domain) => isUnder(host, domain))
    || BRANDS.some(({ domains }) => domains.some((domain) => isUnder(host, domain)));
}

const hasBait = (label) => BAIT_WORDS.some((word) => label.includes(word));

/** "strong": a scam address; "weak": the name is there but nothing else is wrong; null: no trace of the brand. */
function imitates({ pattern, weak, domains }, { host, name, sub, ending }) {
  // "turkiye.gov.tr.odeme.example": the official address is only the beginning of another one.
  if (domains.some((domain) => ('.' + host).includes('.' + domain + '.'))) return 'strong';
  const own = sub ? sub + '.' + name : name;
  if (hasBrand(own, pattern)) {
    const rest = own.replaceAll('-', '').replace(new RegExp(pattern.source.replaceAll('^', '')), '');
    // "ziraatbank.xyz": the bare name under an ending that is not a country's.
    const bareName = !rest && ending.length > 2;
    return hasBait(rest) || bareName ? 'strong' : 'weak';
  }
  if (hasBrand(own, weak) && hasBait(own)) return 'strong';
  // "garant1bbva": digits stand for letters, 1 for "i" or "l".
  const readings = ['i', 'l'].map((one) => replaceAll(own, { ...DIGITS, 1: one }));
  return readings.some((reading) => reading !== own && hasBrand(reading, pattern)) ? 'strong' : null;
}

function findBrand(host) {
  const parts = { host, ...splitHost(host) };
  for (const brand of BRANDS) {
    const { title } = brand;
    const match = imitates(brand, parts);
    if (match === 'strong') return { level: 'high', warning: `${title} adresini taklit ediyor. Bu adres ${title} resmi sitesi değil.` };
    if (match === 'weak') return { level: 'medium', warning: `Adreste ${title} adı geçiyor ama bilinen resmi adreslerinden değil.` };
  }
  return null;
}

function isBettingBrand(label) {
  return BETTING_BRANDS.some((brand) => label.startsWith(brand) && AFTER_BETTING_BRAND.test(label.slice(brand.length)));
}

function findBetting(host) {
  const { name, sub } = splitHost(host);
  // "yenibet77" is read as "yenibet"; a host label has at most 63 characters.
  const bare = name.replace(/(?<!\d)\d+$/, '');
  if ([name, ...sub.split('.')].some(isBettingBrand)) {
    return { level: 'high', warning: 'Bahis veya kumar sitesi. İzinsiz bahis siteleri yasa dışıdır; para ve kart bilgisi vermeyin.' };
  }
  if (BETTING_WORDS.test(name) || (BET_ENDING.test(bare) && !BET_WORDS.test(bare))) {
    return { level: 'medium', warning: 'Bahis veya kumar sitesine benziyor. Para ve kart bilgisi vermeyin.' };
  }
  return null;
}

/** Strongest rule that the address breaks: { level: 'high' | 'medium', warning } or null. */
export function inspectUrl(url, { disguised = false } = {}) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const shown = domainToUnicode(parsed.hostname).toLowerCase().replace(/\.$/, '');
  const turkish = replaceAll(shown, TURKISH);
  const host = replaceAll(turkish, LOOKALIKES);
  const findings = [];

  if (parsed.username.includes('.') || parsed.username.includes('%')) {
    findings.push({ level: 'high', warning: `Gerçek adres gizlenmiş: bağlantı @ işaretinden sonraki ${shown} sitesine gider.` });
  }
  if (host.split('.').some((label, index) => label !== turkish.split('.')[index] && /[a-z]/.test(turkish.split('.')[index]))) {
    findings.push({ level: 'high', warning: 'Adreste Latin harfine benzeyen yabancı harfler var; başka bir siteyi taklit ediyor olabilir.' });
  }
  if (!isOfficial(turkish)) findings.push(findBrand(host), findBetting(host));
  if (/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname) || parsed.hostname.startsWith('[')) {
    findings.push({ level: 'medium', warning: 'Site adı yerine IP adresi kullanılmış. Kurumlar böyle bağlantı göndermez.' });
  }
  if (SHORTENERS.some((domain) => host === domain || host === 'www.' + domain)) {
    findings.push({ level: 'medium', warning: 'Kısaltılmış bağlantı: hangi siteye gittiği görünmüyor.' });
  }
  if (disguised) {
    findings.push({ level: 'medium', warning: 'Adres bilerek bozuk yazılmış; denetimden kaçmaya çalışıyor olabilir.' });
  }
  const found = findings.filter(Boolean);
  return found.find(({ level }) => level === 'high') ?? found[0] ?? null;
}
