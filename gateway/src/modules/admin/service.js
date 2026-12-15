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

  // ---- The thresholds lease (see updateSettings) ----

  /** Takes the lease: { token, undo }. 503 if it stays taken. */
  async function acquireThresholdsLock(updatedBy) {
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
      const at = now();
      try {
        const lock = await collection('settings').findOneAndUpdate(
          { _id: THRESHOLDS_LOCK, 'value.until': { $lte: at } },
          {
            $inc: { 'value.token': 1 },
            $set: { 'value.until': new Date(at.getTime() + LOCK_LEASE_MS), updatedBy, updatedAt: at },
          },
          { upsert: true, returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
        );
        return { token: lock.value.token, undo: lock.value.undo ?? null };
      } catch (err) {
        if (err?.code !== DUPLICATE_KEY) throw err;
      }
      await sleep(LOCK_RETRY_MS);
    }
    throw serviceUnavailable();
  }

  /** Updates the lease document while `token` still owns it; 503 if a later owner took it. */
  async function updateLock(token, fields) {
    const { matchedCount } = await collection('settings').updateOne(
      { _id: THRESHOLDS_LOCK, 'value.token': token },
      { $set: fields },
      { maxTimeMS: MAX_TIME_MS },
    );
    if (matchedCount === 0) throw serviceUnavailable();
  }
  const saveUndo = (token, undo) => updateLock(token, { 'value.undo': undo });
  // One atomic update: the change is final and the lease is free.
  const commit = (token) => updateLock(token, { 'value.undo': null, 'value.until': new Date(0) });

  /** Marks both thresholds with the token. From here on no earlier owner can write them. */
  async function fenceThresholds(token) {
    for (const key of SETTING_KEYS) {
      try {
        await collection('settings').updateOne(
          { _id: key, fence: { $not: { $gte: token } } },
          { $set: { fence: token }, $setOnInsert: { value: SETTING_DEFAULTS[key], updatedBy: null, updatedAt: now() } },
          { upsert: true, maxTimeMS: MAX_TIME_MS },
        );
      } catch (err) {
        // The document carries a later owner's token.
        if (err?.code === DUPLICATE_KEY) throw serviceUnavailable();
        throw err;
      }
    }
  }

  /** The two threshold documents, in SETTING_KEYS order. */
  async function readThresholds() {
    const rows = await collection('settings')
      .find({ _id: { $in: [...SETTING_KEYS] } }, { maxTimeMS: MAX_TIME_MS })
      .toArray();
    return SETTING_KEYS.map((key) => {
      const row = rows.find(({ _id }) => _id === key);
      if (!row) throw serviceUnavailable(); // deleted after fenceThresholds
      return { key, value: row.value, updatedBy: row.updatedBy ?? null, updatedAt: row.updatedAt };
    });
  }

  /**
   * Writes the documents in `to` whose value differs from `from`; each write
   * needs the token. High goes first when it grows, medium first when high
   * shrinks, so the pair is valid in between for the readers that take no lease.
   */
  async function writeThresholds(token, from, to) {
    const [, highFrom] = from;
    const [mediumTo, highTo] = to;
    for (const next of highTo.value >= highFrom.value ? [highTo, mediumTo] : [mediumTo, highTo]) {
      if (next.value === from.find(({ key }) => key === next.key).value) continue;
      const { matchedCount } = await collection('settings').updateOne(
        { _id: next.key, fence: token },
        { $set: { value: next.value, updatedBy: next.updatedBy, updatedAt: next.updatedAt } },
        { maxTimeMS: MAX_TIME_MS },
      );
      if (matchedCount === 0) throw serviceUnavailable();
    }
  }

  const toSettings = (docs) => Object.fromEntries(docs.map(({ key, value }) => [key, value]));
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
     * the stored pair also with concurrent admins and a paused gateway. MongoDB
     * here is a single server, so there is no multi-document transaction;
     * instead one settings document (THRESHOLDS_LOCK) holds a lease:
     *  - taking it is one conditional update (free or expired) that also
     *    increments its token; a held lease makes the upsert hit the unique
     *    _id (11000), and the request waits a little and tries again;
     *  - the owner first marks both thresholds with its token. Every write needs
     *    that mark, so an owner whose lease ran out (paused process, slow
     *    network) matches nothing and answers 503, its rollback included. The
     *    expiry time only decides who may take over, never who may write;
     *  - the old values are kept in the lease (undo) before the first write.
     *    `commit` clears them and frees the lease in one update. If the owner
     *    stops before that, the next owner puts the old values back first, so
     *    no half change is kept or used as the base of a check.
     * Returns { settings, changes } where changes lists
     * [{ key, before, after }] for the keys whose value changed.
     */
    async updateSettings(patch, { actorId }) {
      const updatedBy = new ObjectId(actorId);
      const { token, undo: unfinished } = await acquireThresholdsLock(updatedBy);
      let undo = unfinished;
      try {
        await fenceThresholds(token);
        let before = await readThresholds();
        if (undo) {
          await writeThresholds(token, before, undo);
          await saveUndo(token, null);
          before = undo;
          undo = null;
        }
        const settings = { ...toSettings(before), ...patch };
        if (!ordered(settings)) throw orderError(patch);
        const changes = before
          .filter(({ key, value }) => settings[key] !== value)
          .map(({ key, value }) => ({ key, before: value, after: settings[key] }));
        if (changes.length > 0) {
          await saveUndo(token, before);
          undo = before;
          const at = now();
          await writeThresholds(token, before, before.map(({ key }) => ({ key, value: settings[key], updatedBy, updatedAt: at })));
        }
        await commit(token);
        return { settings, changes };
      } catch (err) {
        // Put the old values back and free the lease. If this fails too, the
        // undo stays in the lease and the next owner does it.
        try {
          if (undo) {
            // Again, in case the commit was stored and only its answer was lost.
            await saveUndo(token, undo);
            await writeThresholds(token, await readThresholds(), undo);
          }
          await commit(token);
        } catch {
          // the first error is the one to report
        }
        throw err;
      }
    },
  };
}
