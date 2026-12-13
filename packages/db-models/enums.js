// Sabit değerlerin Node tarafındaki tek kaynağı (docs/enums.md, ORT-02 `contracts-v1`).
// İki yerden okunur:
//  - Mongoose modelleri (bu paket) ve paketi kullanan servisler: require('@fraudshield/db-models').enums
//  - db/init/01-collections.js: $jsonSchema enum'ları buradan üretilir (mongosh require ile alır).
// Bu yüzden dosya CommonJS'tir ve hiçbir pakete bağımlı değildir.
// Değer eklemek/değiştirmek docs/decisions.md başındaki değişiklik kuralına tabidir.
'use strict';

const freeze = (values) => Object.freeze([...values]);

const LABELS = freeze(['normal', 'advertisement', 'fraud']);
const RISK_LEVELS = freeze(['low', 'medium', 'high']); // yalnız gateway hesaplar (settings eşikleri)
const CHANNELS = freeze(['sms', 'whatsapp', 'email']); // messages discriminatorKey
const NOTIFICATION_CHANNELS = freeze(['email', 'in_app']);
const EVENT_TYPES = freeze(['HIGH_RISK_DETECTED', 'FAMILY_INVITE', 'COMPLAINT_STATUS_CHANGED']);
const COMPLAINT_STATUSES = freeze(['pending', 'received', 'in_review', 'resolved', 'rejected', 'failed']);
const INSTITUTION_STATUSES = freeze(['RECEIVED', 'IN_REVIEW', 'RESOLVED', 'REJECTED']); // SOAP (complaint.wsdl)
const NOTIFICATION_STATUSES = freeze(['queued', 'sent', 'failed']);
const VERDICTS = freeze(['clean', 'malicious', 'unknown']);
const LINK_SOURCES = freeze(['blacklist', 'cache', 'safe_browsing']); // messages.links[].source ayrıca null olabilir
const ROLES = freeze(['user', 'admin']); // uygulama rolü (JWT role, users.role, roles.name)
const MEMBER_ROLES = freeze(['protected', 'guardian']); // family_groups.members[].role, invites[].role
const FEEDBACK_STATUSES = freeze(['pending', 'approved', 'rejected']);
const STEP_NAMES = freeze(['classify', 'link_check', 'reported_number', 'persist', 'notify']);

// Yalnız veritabanında görülen değerler (docs/enums.md "Mongo'ya özgü değerler").
const SENDER_KINDS = freeze(['phone', 'alphanumeric']);
const BLACKLIST_SOURCES = freeze(['seed', 'safe_browsing']);
const SAMPLE_SOURCES = freeze(['turkish_sms', 'collected', 'synthetic', 'feedback']);
const SPLITS = freeze(['train', 'val', 'test']);
const PATTERN_TYPES = freeze(['keyword', 'regex']);

// scam_categories.slug kök listesi (Kişi 1). Alt kategoriler seed'de (K4-05) gelir; bu yüzden
// şemalarda enum değil SLUG biçimi kullanılır. 'other' tetikleyicisi olmayan analizler içindir.
const ROOT_CATEGORY_SLUGS = freeze([
  'urgency', 'credential-request', 'prize-reward', 'institution-impersonation',
  'suspicious-link', 'money-transfer', 'other',
]);
const DEFAULT_CATEGORY = 'other';

// Düz nesne: ESM'den `import { LABELS } from '@fraudshield/db-models/enums.js'` çalışsın diye
// (Node, CommonJS adlı dışa aktarımlarını yalnız düz nesne yazımından tanır).
module.exports = {
  LABELS,
  RISK_LEVELS,
  CHANNELS,
  NOTIFICATION_CHANNELS,
  EVENT_TYPES,
  COMPLAINT_STATUSES,
  INSTITUTION_STATUSES,
  NOTIFICATION_STATUSES,
  VERDICTS,
  LINK_SOURCES,
  ROLES,
  MEMBER_ROLES,
  FEEDBACK_STATUSES,
  STEP_NAMES,
  SENDER_KINDS,
  BLACKLIST_SOURCES,
  SAMPLE_SOURCES,
  SPLITS,
  PATTERN_TYPES,
  ROOT_CATEGORY_SLUGS,
  DEFAULT_CATEGORY,
};
Object.freeze(module.exports);
