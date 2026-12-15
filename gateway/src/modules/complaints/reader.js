import { notFound } from '../../lib/errors.js';

export function presentComplaint(doc, includeEnvelope = false) {
  const result = {
    id: doc.id, messageId: doc.messageId,
    complaintNo: doc.complaintNo ?? null, reportedNumber: doc.reportedNumber,
    category: doc.category, status: doc.status,
    statusHistory: (doc.statusHistory ?? []).map(({ status, at, note }) => ({ status, at, note: note ?? null })),
    createdAt: doc.createdAt, updatedAt: doc.updatedAt ?? doc.createdAt,
  };
  if (includeEnvelope) result.rawSoapEnvelope = {
    request: doc.rawSoapEnvelope?.request ?? null,
    response: doc.rawSoapEnvelope?.response ?? null,
  };
  return result;
}

export function createComplaintReader({ complaints }) {
  return {
    async list(userId, { page, limit }) {
      const { items, total } = await complaints.list(userId, { page, limit });
      return { items: items.map((doc) => presentComplaint(doc)), page, limit, total };
    },
    async get(userId, complaintId) {
      const doc = await complaints.get(userId, complaintId);
      if (!doc) throw notFound();
      return presentComplaint(doc, true);
    },
  };
}
