// 24 koleksiyonun Mongoose modelleri (K4-04).
//
// Kurallar:
//  - Koleksiyon adı her modelde açıkça verilir (`collection`), yoksa Mongoose adı çoğullaştırıp
//    25. bir koleksiyon açar.
//  - İndeks ve doğrulayıcıların tek kaynağı db/init/01-collections.js'tir. Şemalarda `index`/`unique`
//    yoktur; her şemada `autoIndex: false` ve `autoCreate: false` vardır (connect() bunu bağlantıda da verir).
//    Aksi halde `risk_events` time-series yerine normal koleksiyon olarak açılabilir.
//  - Zaman alanları koleksiyonun gerçek alanlarıyla eşlenir: yalnız createdAt olan koleksiyonda
//    updatedAt yazılmaz (`timestamps` her modelde ayrı ayarlıdır).
//  - Yarı yapısal alanlar (`payload`, `details`, `rawResponse`, `hyperparams`, `settings.value`)
//    Schema.Types.Mixed'tir. Mixed alanın İÇİNİ değiştirip save() edecekseniz önce
//    doc.markModified('<alan>') çağırın; Mongoose Mixed içindeki değişikliği kendisi görmez.
'use strict';

const mongoose = require('mongoose');
const E = require('../enums.js');
const S = require('./subschemas.js');
const { deriveSenderFields } = require('./sender.js');

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const Mixed = Schema.Types.Mixed;

const HEX64 = /^[a-f0-9]{64}$/;
const HEX24 = /^[a-f0-9]{24}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// E-posta: init betiğindeki desenle aynı kural, düzenli ifade yerine fonksiyonla (geri izleme yok).
const isEmail = (v) => {
  if (typeof v !== 'string' || /\s/.test(v)) return false;
  const parts = v.split('@');
  if (parts.length !== 2 || !parts[0]) return false;
  const dot = parts[1].lastIndexOf('.');
  return dot > 0 && dot < parts[1].length - 1;
};
const EMAIL = { validator: isEmail, message: '{PATH} geçerli bir e-posta adresi değil' };
const PHONE = /^\+[1-9]\d{6,14}$/;
const COMPLAINT_NO = /^CMP-\d{4}-[A-Z0-9]{8}$/;

const CREATED = { createdAt: true, updatedAt: false };
const UPDATED = { createdAt: false, updatedAt: true };
const BOTH = true;

const sub = (definition, options) => new Schema(definition, { _id: false, ...options });
const nullableRef = (ref) => ({ type: ObjectId, ref, default: null });
const atLeastOne = { validator: (v) => Array.isArray(v) && v.length > 0, message: '{PATH} en az bir öğe içermeli' };

/** Ortak şema seçenekleri: koleksiyon adı açık, otomatik koleksiyon/indeks yok. */
function schema(definition, collection, options = {}) {
  return new Schema(definition, {
    collection,
    autoCreate: false,
    autoIndex: false,
    strict: true,
    ...options,
  });
}

// ---------------- Kimlik ve oturum ----------------

const userSchema = schema({
  email: { type: String, required: true, lowercase: true, trim: true, validate: EMAIL },
  // Varsayılan sorgularda gelmez; giriş kodu .select('+passwordHash') ile ister.
  passwordHash: { type: String, required: true, select: false },
  fullName: { type: String, required: true, trim: true, minlength: 1 },
  role: { type: String, enum: E.ROLES, required: true, default: 'user' },
  preferences: { type: S.Preferences, required: true, default: () => ({}) },
  lastLoginAt: { type: Date, default: null },
}, 'users', {
  timestamps: BOTH,
  toJSON: { versionKey: false, transform: (_doc, ret) => { delete ret.passwordHash; return ret; } },
});

/** Yanıta konabilecek düz nesne: passwordHash ve __v yoktur. */
userSchema.methods.toSafeJSON = function toSafeJSON() {
  const out = this.toObject({ versionKey: false, virtuals: false });
  delete out.passwordHash;
  return out;
};

const roleSchema = schema({
  name: { type: String, enum: E.ROLES, required: true },
  permissions: [{ type: String, match: /^[a-z][a-z-]*:[a-z][a-z-]*$/ }], // <module>:<action>
}, 'roles', { timestamps: CREATED });

const deviceSchema = schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  deviceKey: { type: String, required: true, minlength: 1, maxlength: 200 },
  userAgent: { type: String },
  lastSeenAt: { type: Date },
}, 'devices', { timestamps: CREATED });

const sessionSchema = schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  deviceId: nullableRef('Device'),
  refreshTokenHash: { type: String, required: true, match: HEX64 },
  expiresAt: { type: Date, required: true },
}, 'sessions', { timestamps: CREATED });

// ---------------- Aile ----------------

const familyGroupSchema = schema({
  name: { type: String, required: true, trim: true, minlength: 1 },
  ownerId: { type: ObjectId, ref: 'User', required: true },
  members: { type: [S.Member], validate: atLeastOne },
  invites: { type: [S.Invite] },
}, 'family_groups', { timestamps: BOTH });

// ---------------- Mesaj ve analiz ----------------

// Polimorfik: tek koleksiyon, `channel` discriminator anahtarı (sms | whatsapp | email).
const messageSchema = schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  channel: { type: String, enum: E.CHANNELS, required: true },
  // OpenAPI'de sender isteğe bağlı; gönderensiz mesajda null (#110). O zaman kanala özel alan türetilmez.
  sender: { type: String, minlength: 1, default: null },
  text: { type: String, required: true, minlength: 1 },
  analysis: { type: S.AnalysisSummary },
  links: { type: [S.Link] },
}, 'messages', { discriminatorKey: 'channel', timestamps: CREATED });

/** Kanala özel alanları sender'dan türetir; elle verilmiş değerin üzerine yazmaz. */
function deriveOnValidate() {
  const derived = deriveSenderFields(this.channel, this.sender);
  for (const [key, value] of Object.entries(derived)) {
    const current = this.get(key);
    if (current === undefined || current === null) this.set(key, value);
  }
}

// Discriminator şemalarına seçenek verilmez: seçenekler (koleksiyon, timestamps) ana şemadan gelir.
const smsSchema = new Schema({
  senderKind: { type: String, enum: E.SENDER_KINDS },
  countryCode: { type: String, match: /^[A-Z]{2}$/ },
});
const whatsappSchema = new Schema({
  countryCode: { type: String, match: /^[A-Z]{2}$/ },
});
const emailSchema = new Schema({
  senderDomain: { type: String, lowercase: true },
  subject: { type: String },
});
for (const s of [smsSchema, whatsappSchema, emailSchema]) s.pre('validate', deriveOnValidate);

const analysisResultSchema = schema({
  messageId: { type: ObjectId, ref: 'Message', required: true },
  userId: { type: ObjectId, ref: 'User', required: true },
  label: { type: String, enum: E.LABELS, required: true },
  probabilities: {
    type: sub({
      normal: { type: Number, min: 0, max: 1, required: true },
      advertisement: { type: Number, min: 0, max: 1, required: true },
      fraud: { type: Number, min: 0, max: 1, required: true },
    }),
    required: true,
  },
  riskScore: { type: Number, min: 0, max: 100, required: true },
  riskLevel: { type: String, enum: E.RISK_LEVELS, required: true },
  modelVersion: { type: String, required: true, minlength: 1 },
  triggers: { type: [S.Trigger] },
  matchedPatternIds: [{ type: ObjectId, ref: 'ScamPattern' }], // çoka çok → scam_patterns
  recommendations: [{ type: String }],
  familyNotified: { type: Boolean },
  steps: { type: [S.Step] },
}, 'analysis_results', { timestamps: CREATED });

// ---------------- Link ve katalog ----------------

const linkCheckSchema = schema({
  urlHash: { type: String, required: true, match: HEX64 },
  url: { type: String, required: true, minlength: 1 },
  domain: { type: String },
  verdict: { type: String, enum: E.VERDICTS, required: true },
  source: { type: String, enum: E.LINK_SOURCES, required: true },
  rawResponse: { type: Mixed, default: null },
  checkedAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, required: true }, // TTL
}, 'link_checks');

const blacklistedDomainSchema = schema({
  domain: { type: String, required: true, lowercase: true, match: /^[a-z0-9.-]+\.[a-z]{2,}$/ },
  source: { type: String, enum: E.BLACKLIST_SOURCES, required: true },
  isActive: { type: Boolean, required: true, default: true },
  note: { type: String },
  // Yalnız source 'safe_browsing' (#105): kayıt eşleşen URL'ye ve süreye bağlı, TTL ile silinir.
  urlHash: { type: String, match: HEX64 },
  expiresAt: { type: Date },
}, 'blacklisted_domains', { timestamps: { createdAt: 'addedAt', updatedAt: false } });

const scamCategorySchema = schema({ // ağaç: parentId + ancestors[]
  slug: { type: String, required: true, match: SLUG },
  name: { type: String, required: true, minlength: 1 },
  parentId: nullableRef('ScamCategory'),
  ancestors: [{ type: String, match: SLUG }],
  level: { type: Number, required: true, min: 0, max: 10 },
}, 'scam_categories');

const scamPatternSchema = schema({
  code: { type: String, required: true, match: /^[A-Z]+-\d{3}$/ },
  categorySlug: { type: String, required: true, match: SLUG },
  type: { type: String, enum: E.PATTERN_TYPES, required: true },
  pattern: { type: String, required: true, minlength: 1 },
  weight: { type: Number, required: true, min: 0, max: 1 },
  isActive: { type: Boolean, required: true, default: true },
}, 'scam_patterns');

const reportedNumberSchema = schema({
  number: { type: String, required: true, match: PHONE },
  reportCount: { type: Number, required: true, min: 1, default: 1 },
  firstReportedAt: { type: Date, required: true, default: Date.now },
  lastReportedAt: { type: Date, required: true, default: Date.now },
}, 'reported_numbers');

// ---------------- İhbar ----------------

const complaintSchema = schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  messageId: { type: ObjectId, ref: 'Message', required: true },
  reportedNumber: { type: String },
  category: { type: String, required: true, match: SLUG, maxlength: 64 },
  clientReferenceNo: { type: String, required: true, match: HEX24 },
  complaintNo: { type: String, match: COMPLAINT_NO, default: null }, // SOAP dönmeden önce null
  status: { type: String, enum: E.COMPLAINT_STATUSES, required: true, default: 'pending' },
  statusHistory: { type: [S.StatusEntry], validate: atLeastOne },
  rawSoapEnvelope: { type: S.SoapEnvelope, default: null },
  lastSyncedAt: { type: Date }, // durum eşitleme işinin kayıt tutması (#120); API yanıtında dönmez
}, 'complaints', { timestamps: BOTH });

// complaint-soap bu modeli KULLANMAZ (#95, decisions.md §13.7): kurum dış sistemdir ve kendi veri
// katmanıyla yazar. Model seed (K4-05) ve karşılaştırma betikleri içindir.
const institutionComplaintSchema = schema({
  complaintNo: { type: String, required: true, match: COMPLAINT_NO },
  clientReferenceNo: { type: String, required: true, match: HEX24 },
  reportedNumber: { type: String, required: true },
  messageText: { type: String, required: true },
  category: { type: String, required: true, match: SLUG, maxlength: 64 },
  reporterId: { type: String, required: true },
  status: { type: String, enum: E.INSTITUTION_STATUSES, required: true, default: 'RECEIVED' },
}, 'institution_complaints', { timestamps: { createdAt: 'receivedAt', updatedAt: 'updatedAt' } });

// ---------------- Bildirim ----------------

// notifications koleksiyonunu yalnız notification servisi yazar (readAt dahil); gateway yalnız okur.
const notificationSchema = schema({
  userId: nullableRef('User'), // FAMILY_INVITE'ta hesabı olmayan davetli için null (adres payload.email)
  eventType: { type: String, enum: E.EVENT_TYPES, required: true },
  channel: { type: String, enum: E.NOTIFICATION_CHANNELS, required: true },
  payload: { type: Mixed, required: true },
  title: { type: String },
  body: { type: String },
  dedupeKey: { type: String, required: true, minlength: 1 }, // <eventType>:<olay anahtarı>:<alıcı>:<channel>
  status: { type: String, enum: E.NOTIFICATION_STATUSES, required: true, default: 'queued' },
  attempts: { type: Number, required: true, min: 0, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  lastError: { type: String, default: null },
  readAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
}, 'notifications', { timestamps: CREATED, minimize: false });

const notificationTemplateSchema = schema({
  eventType: { type: String, enum: E.EVENT_TYPES, required: true },
  channel: { type: String, enum: E.NOTIFICATION_CHANNELS, required: true },
  subject: { type: String, default: null },
  body: { type: String, required: true, minlength: 1 },
  variables: [{ type: String }],
}, 'notification_templates', { timestamps: UPDATED });

// ---------------- Geri bildirim ve model ----------------

const userFeedbackSchema = schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  messageId: { type: ObjectId, ref: 'Message', required: true },
  messageText: { type: String, required: true }, // mesaj silinse de geri bildirim okunur kalsın
  isCorrect: { type: Boolean, required: true },
  suggestedLabel: { type: String, enum: [...E.LABELS, null], default: null },
  note: { type: String, default: null },
  status: { type: String, enum: E.FEEDBACK_STATUSES, required: true, default: 'pending' },
  reviewedBy: nullableRef('User'),
  reviewedAt: { type: Date, default: null },
  usedInModelVersion: { type: String, default: null },
}, 'user_feedback', { timestamps: BOTH }); // updatedAt: gateway geri bildirim güncellemesi (#137)

// training_samples ve model_versions'ı yalnız Kişi 1 (ml-service, Python) yazar; seed dokunmaz.
const trainingSampleSchema = schema({
  sampleId: { type: String },
  text: { type: String, required: true, minlength: 1 },
  label: { type: String, enum: E.LABELS, required: true },
  source: { type: String, enum: E.SAMPLE_SOURCES, required: true },
  sourceUrl: { type: String, default: null },
  templateId: { type: String, default: null },
  split: { type: String, enum: E.SPLITS, required: true },
  datasetVersion: { type: String, required: true },
  textHash: { type: String, required: true, match: HEX64 },
}, 'training_samples', { timestamps: CREATED });

const classCounts = sub({ normal: { type: Number, min: 0 }, advertisement: { type: Number, min: 0 }, fraud: { type: Number, min: 0 } });
const modelVersionSchema = schema({
  version: { type: String, required: true, minlength: 1 },
  algorithm: { type: String, required: true },
  hyperparams: { type: Mixed },
  datasetVersion: { type: String, required: true },
  datasetHash: { type: String },
  classCounts: { type: classCounts },
  metrics: {
    type: sub({
      macroF1: { type: Number, required: true, min: 0, max: 1 },
      perClass: [{ type: Mixed }],
      confusionMatrix: [[{ type: Number, min: 0 }]],
    }),
    required: true,
  },
  isActive: { type: Boolean, required: true, default: false },
  trainedAt: { type: Date, required: true },
}, 'model_versions');

// ---------------- İstatistik ve günlük ----------------

const counters = (keys) => sub(Object.fromEntries(keys.map((k) => [k, { type: Number, min: 0, default: 0 }])));
// Bucket: günde bir belge, _id 'YYYY-MM-DD' (Europe/Istanbul). Yazan yalnız recordAnalysisStats().
const dailyStatSchema = schema({
  _id: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  date: { type: Date, required: true }, // o günün İstanbul gece yarısı (UTC olarak)
  totals: {
    type: sub({
      count: { type: Number, min: 0, default: 0 },
      riskScoreSum: { type: Number, min: 0, default: 0 },
      label: { type: counters(E.LABELS) },
      riskLevel: { type: counters(E.RISK_LEVELS) },
      channel: { type: counters(E.CHANNELS) },
    }),
    required: true,
  },
  hourly: { type: Map, of: counters(['count', 'fraud']) }, // anahtar "00".."23"
}, 'daily_stats', { timestamps: UPDATED, versionKey: false });

// Time-series (timeField ts, metaField meta). Sunucu doğrulayıcısı yoktur (Mongo 7.0 izin vermez),
// sözlük denetimi bu şemada ve recordAnalysisStats()'te yapılır.
const riskEventSchema = schema({
  ts: { type: Date, required: true },
  meta: {
    type: sub({
      label: { type: String, enum: E.LABELS, required: true },
      riskLevel: { type: String, enum: E.RISK_LEVELS, required: true },
      channel: { type: String, enum: E.CHANNELS, required: true },
      category: { type: String, required: true, match: SLUG },
    }),
    required: true,
  },
  riskScore: { type: Number, required: true, min: 0, max: 100 },
}, 'risk_events', { versionKey: false });

const auditLogSchema = schema({
  actorId: nullableRef('User'),
  actorRole: { type: String, enum: [...E.ROLES, null], default: null },
  action: { type: String, required: true, match: /^[a-z]+(\.[a-z-]+)+$/ }, // <module>.<işlem>
  // `id` adlı alan Mongoose'un id sanal alanıyla çakışmasın diye id: false.
  resource: { type: sub({ type: { type: String }, id: { type: String, default: null } }, { id: false }) },
  details: { type: Mixed },
  requestId: { type: String, match: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/ },
  ip: { type: String },
}, 'audit_logs', { timestamps: { createdAt: 'at', updatedAt: false } });

const educationContentSchema = schema({
  slug: { type: String, required: true, match: SLUG },
  title: { type: String, required: true, minlength: 1 },
  summary: { type: String },
  body: { type: String, required: true, minlength: 1 },
  categorySlug: { type: String, required: true, match: SLUG },
  tags: [{ type: String }],
  publishedAt: { type: Date, default: null },
}, 'education_contents', { timestamps: UPDATED });

// Anahtar-değer: _id = anahtar (risk.mediumThreshold, risk.highThreshold).
const settingSchema = schema({
  _id: { type: String, required: true, match: /^[a-z]+(\.[a-zA-Z]+)+$/ },
  value: { type: Mixed, required: true },
  description: { type: String },
  updatedBy: nullableRef('User'),
}, 'settings', { timestamps: UPDATED });

// ---------------- Kayıt ----------------

/** Model adı → şema. Sıra docs/nosql/data-model.md §2 ile aynı (24). */
const schemas = {
  User: userSchema,
  Role: roleSchema,
  FamilyGroup: familyGroupSchema,
  Device: deviceSchema,
  Session: sessionSchema,
  Message: messageSchema,
  AnalysisResult: analysisResultSchema,
  LinkCheck: linkCheckSchema,
  ScamCategory: scamCategorySchema,
  ScamPattern: scamPatternSchema,
  ReportedNumber: reportedNumberSchema,
  BlacklistedDomain: blacklistedDomainSchema,
  Complaint: complaintSchema,
  InstitutionComplaint: institutionComplaintSchema,
  Notification: notificationSchema,
  NotificationTemplate: notificationTemplateSchema,
  UserFeedback: userFeedbackSchema,
  TrainingSample: trainingSampleSchema,
  ModelVersion: modelVersionSchema,
  DailyStat: dailyStatSchema,
  RiskEvent: riskEventSchema,
  AuditLog: auditLogSchema,
  EducationContent: educationContentSchema,
  Setting: settingSchema,
};

/** discriminator modeli adı → [kanal değeri, ek şema] */
const messageDiscriminators = {
  SmsMessage: ['sms', smsSchema],
  WhatsappMessage: ['whatsapp', whatsappSchema],
  EmailMessage: ['email', emailSchema],
};

/**
 * Modelleri bir bağlantıya kaydeder (tekrar çağrılırsa var olanları döndürür).
 * Varsayılan bağlantı mongoose'un kendisidir; ayrı bir bağlantı (createConnection) da verilebilir.
 * @param {mongoose.Connection|mongoose.Mongoose} [conn]
 */
function registerModels(conn = mongoose) {
  const models = {};
  for (const [name, s] of Object.entries(schemas)) {
    models[name] = conn.models[name] || conn.model(name, s);
  }
  for (const [name, [value, s]] of Object.entries(messageDiscriminators)) {
    models[name] = models.Message.discriminators?.[name] || models.Message.discriminator(name, s, { value });
  }
  return models;
}

module.exports = { schemas, messageDiscriminators, registerModels };
