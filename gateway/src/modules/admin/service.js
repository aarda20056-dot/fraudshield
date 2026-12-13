// Service of the admin module (K4-09): the user_feedback review queue and the
// two risk thresholds in settings. It only reads and writes the data; the
// handlers write the audit_logs entries.
//
//  - user_feedback: messageText is the copy kept on the feedback (no query on
//    messages for the text); modelLabel comes from messages.analysis.label
//    through messageId. A review is one conditional update on
//    {_id, status: 'pending'}, so two admins cannot both decide: the second
//    gets 409. usedInModelVersion is never touched (ml_service writes it).
//  - settings: key-value documents (_id = key). The gateway's classifier
//    catalog reads them with a 60 s cache (src/lib/classifierCatalog.js), so
//    a new threshold reaches riskLevel within a minute.
import { ObjectId } from 'mongodb';
import { AppError, notFound, serviceUnavailable, validationError } from '../../lib/errors.js';
import { HIGH_THRESHOLD, MEDIUM_THRESHOLD } from './schemas.js';

const MAX_TIME_MS = 2_000;
export const SETTING_KEYS = Object.freeze([MEDIUM_THRESHOLD, HIGH_THRESHOLD]);
export const SETTING_DEFAULTS = Object.freeze({ [MEDIUM_THRESHOLD]: 40, [HIGH_THRESHOLD]: 70 });

export const feedbackAlreadyReviewed = (feedbackId, status) =>
  new AppError(409, 'FEEDBACK_ALREADY_REVIEWED', 'Bu geri bildirim için daha önce karar verildi.', { feedbackId, status });

const hex = (id) => (id ? id.toHexString() : null);

function toFeedback(doc, modelLabel) {
  return {
    id: hex(doc._id),
    messageId: hex(doc.messageId),
    messageText: doc.messageText,
    ...(modelLabel && { modelLabel }),
    isCorrect: doc.isCorrect,
    suggestedLabel: doc.suggestedLabel ?? null,
    note: doc.note ?? null,
    status: doc.status,
    reviewedBy: hex(doc.reviewedBy ?? null),
    reviewedAt: doc.reviewedAt ?? null,
    createdAt: doc.createdAt,
  };
}

// messages.analysis.label of the feedback's message; only that one field is read.
const MODEL_LABEL_LOOKUP = {
  $lookup: {
    from: 'messages',
    localField: 'messageId',
    foreignField: '_id',
    pipeline: [{ $project: { _id: 0, label: '$analysis.label' } }],
    as: 'message',
  },
};

/** @param {import('mongodb').Db | undefined} db  without a database every call answers 503 */
export function createAdminService(db, { now = () => new Date() } = {}) {
  const collection = (name) => {
    if (!db) throw serviceUnavailable();
    return db.collection(name);
  };

  async function modelLabelOf(messageId) {
    const message = await collection('messages').findOne(
      { _id: messageId },
      { projection: { 'analysis.label': 1 }, maxTimeMS: MAX_TIME_MS },
    );
    return message?.analysis?.label ?? null;
  }

  async function readSettings() {
    const rows = await collection('settings')
      .find({ _id: { $in: [...SETTING_KEYS] } }, { maxTimeMS: MAX_TIME_MS })
      .toArray();
    const values = new Map(rows.map(({ _id, value }) => [_id, value]));
    return Object.fromEntries(SETTING_KEYS.map((key) => [key, values.get(key) ?? SETTING_DEFAULTS[key]]));
  }

  return {
    /** The review queue, oldest first: { items, page, limit, total }. */
    async listFeedback({ status, page, limit }) {
      const filter = status ? { status } : {};
      const feedback = collection('user_feedback');
      const [docs, total] = await Promise.all([
        feedback
          .aggregate(
            [
              { $match: filter },
              { $sort: { createdAt: 1, _id: 1 } },
              { $skip: (page - 1) * limit },
              { $limit: limit },
              MODEL_LABEL_LOOKUP,
            ],
            { maxTimeMS: MAX_TIME_MS },
          )
          .toArray(),
        feedback.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
      ]);
      return { items: docs.map((doc) => toFeedback(doc, doc.message[0]?.label)), page, limit, total };
    },

    /**
     * approved | rejected on a pending feedback. Returns { feedback, before }:
     * the answer body and the status it had. 404 if there is no such
     * feedback, 409 FEEDBACK_ALREADY_REVIEWED if it was decided before.
     */
    async reviewFeedback(id, { status, reviewerId }) {
      const _id = new ObjectId(id);
      const at = now();
      const updated = await collection('user_feedback').findOneAndUpdate(
        { _id, status: 'pending' },
        { $set: { status, reviewedBy: new ObjectId(reviewerId), reviewedAt: at, updatedAt: at } },
        { returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
      );
      if (!updated) {
        const existing = await collection('user_feedback').findOne(
          { _id },
          { projection: { status: 1 }, maxTimeMS: MAX_TIME_MS },
        );
        if (!existing) throw notFound();
        throw feedbackAlreadyReviewed(id, existing.status);
      }
      return { feedback: toFeedback(updated, await modelLabelOf(updated.messageId)), before: 'pending' };
    },

    getSettings: readSettings,

    /**
     * Writes the given thresholds. The rule 0 < medium < high <= 100 is
     * checked on the values after the change, so a single key is checked
     * against the stored other one. Returns { settings, changes } where
     * changes lists [{ key, before, after }] for the keys whose value changed.
     */
    async updateSettings(patch, { actorId }) {
      const before = await readSettings();
      const after = { ...before, ...patch };
      if (!(after[MEDIUM_THRESHOLD] < after[HIGH_THRESHOLD])) {
        const key = patch[HIGH_THRESHOLD] === undefined ? MEDIUM_THRESHOLD : HIGH_THRESHOLD;
        throw validationError([
          { path: key, message: `${MEDIUM_THRESHOLD} değeri ${HIGH_THRESHOLD} değerinden küçük olmalı` },
        ]);
      }
      const changes = SETTING_KEYS.filter((key) => patch[key] !== undefined && patch[key] !== before[key]).map(
        (key) => ({ key, before: before[key], after: after[key] }),
      );
      const at = now();
      const updatedBy = new ObjectId(actorId);
      for (const { key, after: value } of changes) {
        await collection('settings').updateOne(
          { _id: key },
          { $set: { value, updatedBy, updatedAt: at } },
          { upsert: true, maxTimeMS: MAX_TIME_MS },
        );
      }
      return { settings: after, changes };
    },
  };
}
