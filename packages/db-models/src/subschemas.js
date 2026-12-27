// Gömülü alt şemalar (K4-04). Hepsi `_id: false`: gömülü belgeler kendi kimliğini taşımaz,
// dizideki öğe konumla ya da kendi anahtarıyla (userId, token, url) bulunur.
// Alan adları ve zorunluluklar db/init/01-collections.js'teki $jsonSchema ile aynıdır;
// fark betiği (npm run check:schema -w packages/db-models) ikisini karşılaştırır.
'use strict';

const { Schema } = require('mongoose');
const E = require('../enums.js');

const ObjectId = Schema.Types.ObjectId;
const sub = (definition) => new Schema(definition, { _id: false });

/** messages.analysis: analysis_results'ın özeti (genişletilmiş referans). riskLevel gateway'den hazır gelir. */
const AnalysisSummary = sub({
  label: { type: String, enum: E.LABELS, required: true },
  riskScore: { type: Number, min: 0, max: 100, required: true },
  riskLevel: { type: String, enum: E.RISK_LEVELS, required: true },
  modelVersion: { type: String, required: true },
});

/** messages.links[]: source null ise link-check'e ulaşılamamıştır ve verdict 'unknown' olur. warning yalnız adres kuralı eşleşince yazılır. */
const Link = sub({
  url: { type: String, required: true, minlength: 1 },
  verdict: { type: String, enum: E.VERDICTS, required: true },
  source: { type: String, enum: [...E.LINK_SOURCES, null], default: null },
  warning: { type: String },
});

/** family_groups.members[] */
const Member = sub({
  userId: { type: ObjectId, ref: 'User', required: true },
  role: { type: String, enum: E.MEMBER_ROLES, required: true },
  joinedAt: { type: Date, required: true, default: Date.now },
});

/** family_groups.invites[]: token yanıtlarda hiç dönmez; acceptedAt null = açık davet. */
const Invite = sub({
  email: { type: String, required: true, lowercase: true, trim: true },
  token: { type: String, required: true, minlength: 16 },
  role: { type: String, enum: E.MEMBER_ROLES, required: true },
  expiresAt: { type: Date, required: true },
  acceptedAt: { type: Date, default: null },
});

/** users.preferences (bire bir gömülü). Varsayılanlar: iki kanal açık, mesaj metni paylaşılmaz. */
const Preferences = sub({
  notifications: {
    type: sub({
      email: { type: Boolean, required: true, default: true },
      inApp: { type: Boolean, required: true, default: true },
    }),
    required: true,
    default: () => ({}),
  },
  shareMessageText: { type: Boolean, required: true, default: false },
});

/** complaints.statusHistory[] */
const StatusEntry = sub({
  status: { type: String, enum: E.COMPLAINT_STATUSES, required: true },
  at: { type: Date, required: true, default: Date.now },
  note: { type: String, default: null },
});

/** analysis_results.steps[] */
const Step = sub({
  name: { type: String, enum: E.STEP_NAMES, required: true },
  durationMs: { type: Number, min: 0, required: true },
});

/** analysis_results.triggers[] (Kişi 1'in ClassifyResponse.triggers'ı) */
const Trigger = sub({
  term: { type: String, required: true },
  category: { type: String, required: true },
  weight: { type: Number, min: 0, max: 1, required: true },
  patternCode: { type: String },
});

/** complaints.rawSoapEnvelope: yalnız ihbar detayında gösterilir. */
const SoapEnvelope = sub({
  request: { type: String, default: null },
  response: { type: String, default: null },
});

module.exports = {
  AnalysisSummary,
  Link,
  Member,
  Invite,
  Preferences,
  StatusEntry,
  Step,
  Trigger,
  SoapEnvelope,
};
