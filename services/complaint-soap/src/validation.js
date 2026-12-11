// CreateComplaint doğrulaması. soap paketi isteği XSD'ye göre denetlemez; WSDL'deki kısıtlar
// (docs/soap-examples.md "Alan kısıtları") burada uygulanır, ihlal INVALID_REQUEST döner.
// İki desen WSDL'deki xsd:pattern değerleriyle ve veritabanı doğrulayıcısıyla (Kişi 4,
// db/init/01-collections.js) aynıdır; üçünün eşit kaldığını test denetler (#96):
//   - clientReferenceNo: gateway'deki messages kaydının kimliği, 24 karakterlik onaltılık metin
//   - category: scam_categories.slug biçimi (küçük harf, rakam, tire)

export const CLIENT_REFERENCE_NO = /^[a-f0-9]{24}$/;
export const CATEGORY = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// XSD uzunluğu karakter (kod noktası) sayar; String#length UTF-16 birimi sayar.
const charLength = (s) => [...s].length;

function text(value, { min, max, multiline = false }) {
  if (typeof value !== 'string') return 'zorunlu';
  if (value.trim().length === 0) return 'boş olamaz';
  const length = charLength(value);
  if (length < min || length > max) return `${min}-${max} karakter olmalı`;
  if (CONTROL_CHARS.test(value) || (!multiline && /[\r\n\t]/.test(value))) return 'denetim karakteri içeremez';
  return null;
}

const RULES = {
  clientReferenceNo: (v) =>
    typeof v === 'string' && CLIENT_REFERENCE_NO.test(v) ? null : '24 karakterlik onaltılık kimlik olmalı',
  reportedNumber: (v) => text(v, { min: 1, max: 254 }),
  messageText: (v) => text(v, { min: 1, max: 2000, multiline: true }),
  category: (v) => text(v, { min: 1, max: 64 }) ?? (CATEGORY.test(v) ? null : 'küçük harf, rakam ve tireden oluşmalı'),
  reporterId: (v) => text(v, { min: 1, max: 64 }),
};

export const CREATE_FIELDS = Object.keys(RULES);

/**
 * @returns {{field: string, message: string}[]} Boş dizi geçerli demektir.
 */
export function validateCreateComplaint(args) {
  const input = args ?? {};
  const issues = [];
  for (const [field, rule] of Object.entries(RULES)) {
    const message = rule(input[field]);
    if (message) issues.push({ field, message });
  }
  return issues;
}

/** Fault iletisi: "messageText: 1-2000 karakter olmalı; category: zorunlu" */
export const describeIssues = (issues) => issues.map((i) => `${i.field}: ${i.message}`).join('; ');
