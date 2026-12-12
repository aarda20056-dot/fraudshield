// messages koleksiyonunda kanala özel alanların `sender` değerinden türetilmesi
// (docs/nosql/data-model.md §2.6). Mongoose discriminator'ları kaydetmeden önce bunu çağırır;
// resmî mongodb sürücüsüyle yazan servis de (gateway messages, K2-08) aynı fonksiyonu kullanabilir.
'use strict';

const PHONE = /^\+?[0-9]{7,15}$/;

// Ülke kodu → ISO 3166-1 alfa-2. En uzun önek önce denenir (ör. +994 AZ, +90 TR).
// Liste tam değildir; çözülemeyen numarada countryCode yazılmaz (doğrulayıcı null kabul etmez).
const CALLING_CODES = {
  1: 'US', 7: 'RU', 20: 'EG', 27: 'ZA', 30: 'GR', 31: 'NL', 32: 'BE', 33: 'FR', 34: 'ES', 36: 'HU',
  39: 'IT', 40: 'RO', 41: 'CH', 43: 'AT', 44: 'GB', 45: 'DK', 46: 'SE', 47: 'NO', 48: 'PL', 49: 'DE',
  60: 'MY', 61: 'AU', 62: 'ID', 63: 'PH', 64: 'NZ', 65: 'SG', 66: 'TH', 81: 'JP', 82: 'KR', 84: 'VN',
  86: 'CN', 90: 'TR', 91: 'IN', 92: 'PK', 93: 'AF', 94: 'LK', 98: 'IR', 212: 'MA', 213: 'DZ', 216: 'TN',
  218: 'LY', 234: 'NG', 351: 'PT', 352: 'LU', 353: 'IE', 355: 'AL', 357: 'CY', 358: 'FI', 359: 'BG',
  370: 'LT', 371: 'LV', 372: 'EE', 373: 'MD', 374: 'AM', 375: 'BY', 380: 'UA', 381: 'RS', 382: 'ME',
  383: 'XK', 385: 'HR', 386: 'SI', 387: 'BA', 389: 'MK', 420: 'CZ', 421: 'SK', 880: 'BD', 961: 'LB',
  962: 'JO', 963: 'SY', 964: 'IQ', 965: 'KW', 966: 'SA', 967: 'YE', 968: 'OM', 970: 'PS', 971: 'AE',
  972: 'IL', 973: 'BH', 974: 'QA', 992: 'TJ', 993: 'TM', 994: 'AZ', 995: 'GE', 996: 'KG', 998: 'UZ',
};

/**
 * '+905551112233' → 'TR'. Yalnız '+' ile başlayan uluslararası biçim çözülür; '0555…' gibi yerel
 * yazımda hangi ülke olduğu kesin olmadığından null döner.
 * @param {string} phone boşlukları silinmiş numara
 * @returns {string|null}
 */
function countryCodeOf(phone) {
  if (!phone.startsWith('+')) return null;
  const digits = phone.slice(1);
  for (const length of [3, 2, 1]) {
    const code = CALLING_CODES[digits.slice(0, length)];
    if (code) return code;
  }
  return null;
}

/**
 * Kanala özel alanlar. Boş anahtar yazılmaz: dönen nesne doğrudan $set'e ya da belgeye eklenebilir.
 *  - sms: senderKind ('phone' | 'alphanumeric'), phone ise countryCode
 *  - whatsapp: countryCode
 *  - email: senderDomain ('@' sonrası, küçük harf)
 * @param {'sms'|'whatsapp'|'email'} channel
 * @param {string|null|undefined} sender
 * @returns {{senderKind?: string, countryCode?: string, senderDomain?: string}}
 */
function deriveSenderFields(channel, sender) {
  if (typeof sender !== 'string' || sender.trim() === '') return {};
  const out = {};
  if (channel === 'email') {
    const at = sender.lastIndexOf('@');
    const domain = at >= 0 ? sender.slice(at + 1).trim().toLowerCase() : '';
    if (domain) out.senderDomain = domain;
    return out;
  }
  const compact = sender.replace(/\s+/g, '');
  const isPhone = PHONE.test(compact);
  if (channel === 'sms') out.senderKind = isPhone ? 'phone' : 'alphanumeric';
  if (isPhone && (channel === 'sms' || channel === 'whatsapp')) {
    const country = countryCodeOf(compact);
    if (country) out.countryCode = country;
  }
  return out;
}

module.exports = { deriveSenderFields, countryCodeOf };
