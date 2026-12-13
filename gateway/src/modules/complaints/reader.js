import { ObjectId } from 'mongodb';
import { notFound, serviceUnavailable } from '../../lib/errors.js';

export function presentComplaint(doc, includeEnvelope = false) {
  const result = {
    id: doc._id.toHexString(), messageId: doc.messageId.toHexString(),
    complaintNo: doc.complaintNo ?? null, reportedNumber: doc.reportedNumber,
    category: doc.category, status: doc.status,
    statusHistory: doc.statusHistory.map(({ status, at, note }) => ({ status, at, note: note ?? null })),
    createdAt: doc.createdAt, updatedAt: doc.updatedAt ?? doc.createdAt,
  };
  if (includeEnvelope) result.rawSoapEnvelope = {
    request: doc.rawSoapEnvelope?.request ?? null,
    response: doc.rawSoapEnvelope?.response ?? null,
  };
  return result;
}

export function createComplaintReader(db) {
  const complaints = () => {
    if (!db) throw serviceUnavailable();
    return db.collection('complaints');
  };
  return {
    async list(userId, { page, limit }) {
      const filter = { userId: new ObjectId(userId) };
      const collection = complaints();
      const [docs, total] = await Promise.all([
        collection.find(filter, { projection: { rawSoapEnvelope: 0 } })
          .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
        collection.countDocuments(filter),
      ]);
      return { items: docs.map((doc) => presentComplaint(doc)), page, limit, total };
    },
    async get(userId, complaintId) {
      const doc = await complaints().findOne({ _id: new ObjectId(complaintId), userId: new ObjectId(userId) });
      if (!doc) throw notFound();
      return presentComplaint(doc, true);
    },
  };
}
