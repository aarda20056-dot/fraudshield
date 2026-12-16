// Olay adları ve payload alanları: docs/notification-contract.md §2, docs/enums.md.
// Değerler burada yazılıdır: servis packages/db-models paketine (ve Mongoose'a) bağlanmaz. Paketteki
// enums.js ile aynı kaldıklarını test denetler (test/enums.test.js).

const OBJECT_ID = /^[0-9a-f]{24}$/;
// Alan adı noktayla ayrılmış ve nokta içermeyen parçalardan oluşur; parçalar örtüşmediği için
// geri izleme doğrusal kalır (ReDoS yok).
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export const isObjectId = (v) => typeof v === 'string' && OBJECT_ID.test(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

const objectId = { test: isObjectId, message: '24 karakterlik onaltılık kimlik olmalı' };
const text = { test: isNonEmptyString, message: 'boş olmayan metin olmalı' };

/** eventType → payload alanı → {test, message} */
export const EVENT_PAYLOADS = {
  HIGH_RISK_DETECTED: {
    messageId: objectId,
    riskScore: { test: (v) => Number.isInteger(v) && v >= 0 && v <= 100, message: '0-100 arası tamsayı olmalı' },
    riskLevel: { test: (v) => ['low', 'medium', 'high'].includes(v), message: 'low, medium ya da high olmalı' },
    label: {
      test: (v) => ['normal', 'advertisement', 'fraud'].includes(v),
      message: 'normal, advertisement ya da fraud olmalı',
    },
  },
  FAMILY_INVITE: {
    groupId: objectId,
    email: { test: (v) => typeof v === 'string' && EMAIL.test(v), message: 'geçerli bir e-posta adresi olmalı' },
    token: text,
  },
  COMPLAINT_STATUS_CHANGED: {
    complaintId: objectId,
    complaintNo: {
      test: (v) => typeof v === 'string' && /^CMP-\d{4}-[A-Z0-9]{8}$/.test(v),
      message: 'CMP-<yıl>-<8 karakter> biçiminde olmalı',
    },
    status: {
      test: (v) => ['in_review', 'resolved', 'rejected'].includes(v),
      message: 'in_review, resolved ya da rejected olmalı',
    },
  },
};

export const EVENT_TYPES = Object.keys(EVENT_PAYLOADS);

const BODY_FIELDS = new Set(['eventType', 'userId', 'payload']);

/**
 * POST /internal/notifications gövdesini doğrular.
 * @returns {{path: string, message: string}[]} Boş dizi geçerli demektir.
 */
export function validateNotificationRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return [{ path: '', message: 'gövde bir JSON nesnesi olmalı' }];
  }
  const issues = [];
  for (const key of Object.keys(body)) {
    if (!BODY_FIELDS.has(key)) issues.push({ path: key, message: 'bilinmeyen alan' });
  }
  if (!EVENT_TYPES.includes(body.eventType)) {
    issues.push({ path: 'eventType', message: `şunlardan biri olmalı: ${EVENT_TYPES.join(', ')}` });
  }
  if (!isObjectId(body.userId)) issues.push({ path: 'userId', message: objectId.message });

  const { payload } = body;
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    issues.push({ path: 'payload', message: 'nesne olmalı' });
    return issues;
  }
  const fields = EVENT_PAYLOADS[body.eventType];
  if (!fields) return issues; // eventType hatası zaten eklendi

  for (const [name, rule] of Object.entries(fields)) {
    if (!rule.test(payload[name])) issues.push({ path: `payload.${name}`, message: rule.message });
  }
  for (const key of Object.keys(payload)) {
    // Mesaj metni ya da link gibi fazladan alanlar kayda sızmasın diye reddedilir.
    if (!(key in fields)) issues.push({ path: `payload.${key}`, message: 'bilinmeyen alan' });
  }
  return issues;
}

/**
 * Okundu uçlarının gövdesi: yalnızca {userId} (sözleşme §5).
 * @returns {{path: string, message: string}[]}
 */
export function validateUserIdBody(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return [{ path: '', message: 'gövde bir JSON nesnesi olmalı' }];
  }
  const issues = Object.keys(body)
    .filter((key) => key !== 'userId')
    .map((key) => ({ path: key, message: 'bilinmeyen alan' }));
  if (!isObjectId(body.userId)) issues.push({ path: 'userId', message: objectId.message });
  return issues;
}
