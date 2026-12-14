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
import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { AppError, notFound, serviceUnavailable, validationError } from '../../lib/errors.js';
import { HIGH_THRESHOLD, MEDIUM_THRESHOLD } from './schemas.js';

const MAX_TIME_MS = 2_000;
const DUPLICATE_KEY = 11000;
// Serializes PUT /admin/settings (see updateSettings). A settings document, so
// no new collection; GET /admin/settings and the catalog read only the two keys.
export const THRESHOLDS_LOCK = 'risk.thresholdsLock';
const LOCK_LEASE_MS = 5_000;
const LOCK_RETRY_MS = 25;
const LOCK_ATTEMPTS = 120; // about 3 s of waiting, then 503
const sleep = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});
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

  async function writeSetting(key, value, { updatedBy, at }) {
    await collection('settings').updateOne(
      { _id: key },
      { $set: { value, updatedBy, updatedAt: at } },
      { upsert: true, maxTimeMS: MAX_TIME_MS },
    );
  }

  /** Takes the thresholds lease; returns its owner id. 503 if it stays taken. */
  async function acquireThresholdsLock(updatedBy) {
    const owner = randomUUID();
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
      const at = now();
      try {
        await collection('settings').updateOne(
          { _id: THRESHOLDS_LOCK, 'value.until': { $lte: at } },
          { $set: { value: { owner, until: new Date(at.getTime() + LOCK_LEASE_MS) }, updatedBy, updatedAt: at } },
          { upsert: true, maxTimeMS: MAX_TIME_MS },
        );
        return owner;
      } catch (err) {
        if (err?.code !== DUPLICATE_KEY) throw err;
      }
      await sleep(LOCK_RETRY_MS);
    }
    throw serviceUnavailable();
  }

  async function releaseThresholdsLock(owner) {
    await collection('settings')
      .updateOne(
        { _id: THRESHOLDS_LOCK, 'value.owner': owner },
        { $set: { 'value.until': new Date(0) } },
        { maxTimeMS: MAX_TIME_MS },
      )
      .catch(() => {}); // the lease runs out on its own
  }

  const ordered = (settings) => settings[MEDIUM_THRESHOLD] < settings[HIGH_THRESHOLD];
  const orderError = (patch) => {
    const key = patch[HIGH_THRESHOLD] === undefined ? MEDIUM_THRESHOLD : HIGH_THRESHOLD;
    return validationError([
      { path: key, message: `${MEDIUM_THRESHOLD} değeri ${HIGH_THRESHOLD} değerinden küçük olmalı` },
    ]);
  };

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
     * Writes the given thresholds. The rule 0 < medium < high <= 100 holds for
     * the stored pair also with concurrent admins. MongoDB here is a single
     * server, so there is no multi-document transaction; instead the updates
     * are serialized by a lease on one settings document (THRESHOLDS_LOCK):
     *  - a request takes the lease with one conditional upsert (free or
     *    expired); a held lease makes the upsert hit the unique _id (11000),
     *    and the request waits a little and tries again;
     *  - holding it, the request reads the pair, checks the rule on the
     *    values after the change and writes, so the check always sees the
     *    other admin's finished change (A: medium 65, B: high 50 at the same
     *    time: the second one gets 400);
     *  - with two keys the order keeps the pair valid in between for the
     *    readers that take no lease (classifier catalog): high first when it
     *    grows, medium first when high shrinks;
     *  - the lease ends in `finally`, and on its own after LOCK_LEASE_MS if
     *    the gateway dies while holding it.
     * Returns { settings, changes } where changes lists
     * [{ key, before, after }] for the keys whose value changed.
     */
    async updateSettings(patch, { actorId }) {
      const updatedBy = new ObjectId(actorId);
      const owner = await acquireThresholdsLock(updatedBy);
      try {
        const before = await readSettings();
        const after = { ...before, ...patch };
        if (!ordered(after)) throw orderError(patch);
        const changes = SETTING_KEYS.filter((key) => patch[key] !== undefined && patch[key] !== before[key]).map(
          (key) => ({ key, before: before[key], after: after[key] }),
        );
        const order = after[HIGH_THRESHOLD] >= before[HIGH_THRESHOLD]
          ? [HIGH_THRESHOLD, MEDIUM_THRESHOLD]
          : [MEDIUM_THRESHOLD, HIGH_THRESHOLD];
        const at = now();
        const written = [];
        try {
          for (const key of order) {
            const change = changes.find((c) => c.key === key);
            if (!change) continue;
            await writeSetting(key, change.after, { updatedBy, at });
            written.push(change);
          }
        } catch (err) {
          // A failed second write: put the first one back, so no half change stays.
          for (const change of written.reverse()) {
            await writeSetting(change.key, change.before, { updatedBy, at }).catch(() => {});
          }
          throw err;
        }
        return { settings: after, changes };
      } finally {
        await releaseThresholdsLock(owner);
      }
    },
  };
}
