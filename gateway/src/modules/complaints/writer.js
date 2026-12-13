import { ObjectId } from 'mongodb';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, notFound } from '../../lib/errors.js';
import { categoryFor } from '../messages/analysis.js';
import { presentComplaint } from './reader.js';

const phone = /^\+[1-9][0-9]{6,14}$/;
const complaintNo = /^CMP-[0-9]{4}-[A-Z0-9]{8}$/;

async function reserve(collection, key, fields, at) {
  const pending = { status: 'pending', at, note: null };
  try {
    const { insertedId } = await collection.insertOne({
      ...key, ...fields, status: 'pending', statusHistory: [pending], createdAt: at, updatedAt: at,
    });
    return { id: insertedId, httpStatus: 201 };
  } catch (error) {
    if (error.code !== 11000) throw error;
    const retried = await collection.findOneAndUpdate({ ...key, status: 'failed' }, {
      $set: { status: 'pending', updatedAt: at }, $push: { statusHistory: pending },
    }, { returnDocument: 'after' });
    if (retried) return { id: retried._id, httpStatus: 200 };
    const existing = await collection.findOne(key);
    if (!existing) throw error;
    throw new AppError(409, 'COMPLAINT_ALREADY_EXISTS', 'Bu mesaj daha önce ihbar edildi.', {
      complaintId: existing._id.toHexString(), status: existing.status,
    });
  }
}

function soapFailure(error, id) {
  const details = { complaintId: id.toHexString() };
  switch (error.name) {
    case 'ComplaintTimeoutError':
      return new AppError(504, 'COMPLAINT_SERVICE_TIMEOUT', 'İhbar servisi zamanında yanıt vermedi.', details);
    case 'ComplaintFaultError':
      return new AppError(502, 'COMPLAINT_FAULT', 'İhbar servisi isteği reddetti.', { ...details, faultCode: error.faultCode });
    default:
      return new AppError(502, 'COMPLAINT_SERVICE_UNAVAILABLE', 'İhbar servisine şu an ulaşılamıyor. Daha sonra yeniden gönderebilirsiniz.', details);
  }
}

export function createComplaintWriter(db, soap, store) {
  return async function createComplaint(req) {
    const userId = new ObjectId(req.user.id);
    const messageId = new ObjectId(req.validated.body.messageId);
    const key = { userId, messageId };
    const message = await db.collection('messages').findOne({ _id: messageId, userId });
    if (!message) throw notFound();
    const sender = message.sender;
    if (!sender?.trim()) throw new AppError(400, 'MESSAGE_HAS_NO_SENDER', 'Göndereni olmayan mesaj ihbar edilemez.');

    const analysis = await db.collection('analysis_results').findOne(key, { projection: { triggers: 1 } });
    const category = categoryFor(analysis?.triggers ?? []);
    const clientReferenceNo = messageId.toHexString();
    const fields = { clientReferenceNo, reportedNumber: sender, category };
    const collection = db.collection('complaints');
    const { id, httpStatus } = await reserve(collection, key, fields, new Date());
    const pending = { _id: id, status: 'pending' };

    let answer;
    try {
      answer = await soap.createComplaint({ ...fields, messageText: message.text, reporterId: req.user.id }, { requestId: req.id });
      if (!complaintNo.test(answer.complaintNo) || !(answer.receivedAt instanceof Date) || !Number.isFinite(answer.receivedAt.getTime())) {
        throw Object.assign(new Error('Invalid complaint response'), { rawSoapEnvelope: answer.rawSoapEnvelope });
      }
    } catch (error) {
      const failure = soapFailure(error, id);
      const at = new Date();
      await collection.updateOne(pending, {
        $set: { status: 'failed', updatedAt: at, rawSoapEnvelope: error.rawSoapEnvelope ?? null },
        $push: { statusHistory: { status: 'failed', at, note: failure.code } },
      });
      throw failure;
    }

    const at = answer.receivedAt;
    const received = await collection.findOneAndUpdate(pending, {
      $set: { status: 'received', complaintNo: answer.complaintNo, updatedAt: at, rawSoapEnvelope: answer.rawSoapEnvelope ?? null },
      $push: { statusHistory: { status: 'received', at, note: 'CreateComplaint OK' } },
    }, { returnDocument: 'after' });
    // The institution accepts e-mail and SMS sender IDs too. Only E.164 numbers belong in this collection.
    if (phone.test(sender)) {
      try {
        await db.collection('reported_numbers').updateOne({ number: sender }, {
          $inc: { reportCount: 1 }, $setOnInsert: { firstReportedAt: at }, $max: { lastReportedAt: at },
        }, { upsert: true });
      } catch {
        req.log.warn({ complaintId: id.toHexString() }, 'reported number counter could not be updated');
      }
    }
    await writeAuditLog({ store, log: req.log }, {
      actorId: req.user.id, actorRole: req.user.role, action: 'complaints.create',
      resource: { type: 'complaint', id: id.toHexString() }, req, at,
    });
    return { status: httpStatus, body: presentComplaint(received) };
  };
}
