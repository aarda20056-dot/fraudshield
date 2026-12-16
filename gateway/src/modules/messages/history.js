import { ObjectId } from 'mongodb';
import { AppError, notFound, serviceUnavailable } from '../../lib/errors.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const id = (value) => new ObjectId(value);
// from and to are Europe/Istanbul days (contract); Türkiye is UTC+3 all year.
const startOfDay = (day) => new Date(`${day}T00:00:00.000+03:00`);

function feedbackResponse(doc) {
  return {
    id: doc._id.toHexString(), messageId: doc.messageId.toHexString(), isCorrect: doc.isCorrect,
    suggestedLabel: doc.suggestedLabel ?? null, note: doc.note ?? null, status: doc.status,
    createdAt: doc.createdAt, updatedAt: doc.updatedAt ?? doc.createdAt,
  };
}

export function createHistory(db) {
  const collection = (name) => {
    if (!db) throw serviceUnavailable();
    return db.collection(name);
  };
  return {
    async list(userId, { page, limit, label, riskLevel, from, to, q }) {
      const filter = { userId: id(userId) };
      if (label) filter['analysis.label'] = label;
      if (riskLevel) filter['analysis.riskLevel'] = riskLevel;
      if (from || to) {
        filter.createdAt = {};
        if (from) filter.createdAt.$gte = startOfDay(from);
        if (to) filter.createdAt.$lt = new Date(startOfDay(to).getTime() + 86_400_000);
      }
      if (q) {
        const match = { $regex: escapeRegex(q), $options: 'i' };
        filter.$or = [{ text: match }, { sender: match }];
      }
      const messages = collection('messages');
      const [docs, total] = await Promise.all([
        messages.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
        messages.countDocuments(filter),
      ]);
      const items = docs.map((doc) => ({
        id: doc._id.toHexString(), channel: doc.channel, sender: doc.sender ?? null,
        textPreview: doc.text.length > 120 ? `${doc.text.slice(0, 120)}…` : doc.text,
        label: doc.analysis.label, riskScore: doc.analysis.riskScore, riskLevel: doc.analysis.riskLevel,
        createdAt: doc.createdAt,
      }));
      return { items, page, limit, total };
    },
    async get(userId, messageId) {
      const filter = { _id: id(messageId), userId: id(userId) };
      const doc = await collection('messages').findOne(filter);
      if (!doc) throw notFound();
      const result = await collection('analysis_results').findOne({ messageId: doc._id, userId: filter.userId });
      if (!result) throw notFound();
      return {
        id: doc._id.toHexString(), text: doc.text, sender: doc.sender ?? null, channel: doc.channel,
        label: result.label, riskScore: result.riskScore, riskLevel: result.riskLevel,
        modelVersion: result.modelVersion, triggers: result.triggers ?? [], links: doc.links ?? [],
        recommendations: result.recommendations ?? [], familyNotified: result.familyNotified ?? false,
        steps: result.steps, createdAt: doc.createdAt,
      };
    },
    async submitFeedback(userId, messageId, { isCorrect, suggestedLabel, note }) {
      const key = { messageId: id(messageId), userId: id(userId) };
      const message = await collection('messages').findOne(
        { _id: key.messageId, userId: key.userId }, { projection: { text: 1 } },
      );
      if (!message) throw notFound();

      const feedback = collection('user_feedback');
      const at = new Date();
      const pending = { ...key, status: 'pending' };
      const fields = { isCorrect, suggestedLabel: suggestedLabel ?? null, note: note ?? null, updatedAt: at };
      try {
        const { value, lastErrorObject } = await feedback.findOneAndUpdate(pending, {
          $set: fields,
          $setOnInsert: { messageText: message.text, createdAt: at },
        }, { upsert: true, returnDocument: 'after', includeResultMetadata: true });
        return { status: lastErrorObject.updatedExisting ? 200 : 201, body: feedbackResponse(value) };
      } catch (error) {
        if (error.code !== 11000) throw error;
        // A concurrent insert may win the unique index. Only edit a pending record.
        const updated = await feedback.findOneAndUpdate(pending, { $set: fields }, { returnDocument: 'after' });
        if (updated) return { status: 200, body: feedbackResponse(updated) };
        const reviewed = await feedback.findOne(key, { projection: { status: 1 } });
        if (!reviewed) throw error;
        throw new AppError(409, 'FEEDBACK_ALREADY_REVIEWED', 'Bu geri bildirim incelendi, artık değiştirilemez.', {
          feedbackId: reviewed._id.toHexString(), status: reviewed.status,
        });
      }
    },
  };
}
