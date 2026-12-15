import { ObjectId } from 'mongodb';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, notFound } from '../../lib/errors.js';
import { categoryFor } from '../messages/analysis.js';
import { presentComplaint } from './reader.js';

const phone = /^\+[1-9][0-9]{6,14}$/;
const complaintNo = /^CMP-[0-9]{4}-[A-Z0-9]{8}$/;

function soapFailure(error, id) {
  const details = { complaintId: id };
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
  const { complaints } = store;
  return async function createComplaint(req) {
    const userId = new ObjectId(req.user.id);
    const messageId = new ObjectId(req.validated.body.messageId);
    const key = { userId, messageId };
    const message = await db.collection('messages').findOne({ _id: messageId, userId });
    if (!message) throw notFound();
    const sender = message.sender;
    if (!sender?.trim()) {
      throw new AppError(400, 'MESSAGE_HAS_NO_SENDER', 'Gönderen bilgisi olmayan mesaj ihbar edilemez.', {
        messageId: messageId.toHexString(),
      });
    }

    const analysis = await db.collection('analysis_results').findOne(key, { projection: { triggers: 1 } });
    const category = categoryFor(analysis?.triggers ?? []);
    const clientReferenceNo = messageId.toHexString();
    const fields = { clientReferenceNo, reportedNumber: sender, category };
    const { complaint, created, conflict } = await complaints.reserve(req.user.id, clientReferenceNo, fields, new Date());
    if (conflict) {
      throw new AppError(409, 'COMPLAINT_ALREADY_EXISTS', 'Bu mesaj daha önce ihbar edildi.', {
        complaintId: conflict.id, status: conflict.status,
      });
    }
    const { id } = complaint;

    let answer;
    try {
      answer = await soap.createComplaint({
        clientReferenceNo: complaint.clientReferenceNo, reportedNumber: complaint.reportedNumber,
        category: complaint.category, messageText: message.text, reporterId: req.user.id,
      }, { requestId: req.id });
      if (!complaintNo.test(answer.complaintNo) || !(answer.receivedAt instanceof Date) || !Number.isFinite(answer.receivedAt.getTime())) {
        throw Object.assign(new Error('Invalid complaint response'), { rawSoapEnvelope: answer.rawSoapEnvelope });
      }
    } catch (error) {
      const failure = soapFailure(error, id);
      await complaints.finishSubmission(id, {
        status: 'failed', at: new Date(), note: failure.code, rawSoapEnvelope: error.rawSoapEnvelope ?? null,
      });
      throw failure;
    }

    const at = answer.receivedAt;
    const received = await complaints.finishSubmission(id, {
      status: 'received', at, complaintNo: answer.complaintNo, rawSoapEnvelope: answer.rawSoapEnvelope ?? null,
      note: 'CreateComplaint OK',
    });
    // The institution accepts e-mail and SMS sender IDs too. Only E.164 numbers belong in this collection.
    if (phone.test(sender)) {
      try {
        await db.collection('reported_numbers').updateOne({ number: sender }, {
          $inc: { reportCount: 1 }, $setOnInsert: { firstReportedAt: at }, $max: { lastReportedAt: at },
        }, { upsert: true });
      } catch {
        req.log.warn({ complaintId: id }, 'reported number counter could not be updated');
      }
    }
    await writeAuditLog({ store, log: req.log }, {
      actorId: req.user.id, actorRole: req.user.role, action: 'complaints.create',
      resource: { type: 'complaint', id }, req, at,
    });
    return { status: created ? 201 : 200, body: presentComplaint(received) };
  };
}
