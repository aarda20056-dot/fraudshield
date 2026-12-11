// ComplaintService → ComplaintPort → operasyonlar. Adlar WSDL'deki service, port ve
// operation adlarıyla harfi harfine aynı olmalıdır; soap paketi isteği bu adlarla eşler.
// Metotlar Promise döner; soap paketi sonucu bekler, `Fault` taşıyan hatayı Fault zarfına çevirir.
import { complaintFault } from './fault.js';
import { COMPLAINT_NO_PATTERN, generateComplaintNo } from './complaint-no.js';
import { duplicateKeyField } from './repository.js';
import { describeIssues, validateCreateComplaint } from './validation.js';

// Rastgele 8 karakterde (36^8 ≈ 2,8 × 10^12) çakışma pratikte olmaz; sınır sonsuz döngüye karşıdır.
const MAX_NUMBER_ATTEMPTS = 5;

/** xsd:dateTime, milisaniyesiz: 2026-12-09T09:20:01Z */
export const toXsdDateTime = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

const isFault = (err) => err && typeof err === 'object' && 'Fault' in err;

/**
 * @param {object} deps
 * @param {import('pino').Logger} deps.logger
 * @param {ReturnType<import('./repository.js').createComplaintRepository>} deps.repository
 * @param {() => Date} [deps.now]
 * @param {(now: Date) => string} [deps.nextComplaintNo]
 */
export function createComplaintService({
  logger,
  repository,
  now = () => new Date(),
  nextComplaintNo = generateComplaintNo,
}) {
  // Her operasyon aynı kalıptan geçer: requestId ile logla, beklenmeyen hatayı INTERNAL_ERROR yap.
  const operation = (name, handler) => async (args, _callback, _headers, req) => {
    const log = logger.child({ requestId: req?.headers?.['x-request-id'], operation: name });
    try {
      return await handler(args ?? {}, log);
    } catch (err) {
      if (isFault(err)) throw err;
      log.error({ err }, 'beklenmeyen hata');
      throw complaintFault('INTERNAL_ERROR', 'Kurum servisinde beklenmeyen bir hata oluştu.');
    }
  };

  const responseOf = (doc) => ({
    complaintNo: doc.complaintNo,
    status: doc.status,
    receivedAt: toXsdDateTime(doc.receivedAt),
  });

  async function createComplaint(args, log) {
    const issues = validateCreateComplaint(args);
    if (issues.length > 0) {
      log.warn({ issues }, 'geçersiz ihbar');
      throw complaintFault('INVALID_REQUEST', `İhbar doğrulanamadı: ${describeIssues(issues)}.`);
    }

    const { clientReferenceNo } = args;
    for (let attempt = 1; attempt <= MAX_NUMBER_ATTEMPTS; attempt += 1) {
      const at = now();
      const doc = {
        complaintNo: nextComplaintNo(at),
        clientReferenceNo,
        reportedNumber: args.reportedNumber,
        messageText: args.messageText,
        category: args.category,
        reporterId: args.reporterId,
        status: 'RECEIVED',
        receivedAt: at,
        updatedAt: at,
      };
      try {
        await repository.insert(doc);
        log.info({ clientReferenceNo, complaintNo: doc.complaintNo }, 'ihbar kaydedildi');
        return responseOf(doc);
      } catch (err) {
        const field = duplicateKeyField(err);
        if (field === 'clientReferenceNo') {
          // Aynı referans daha önce (ya da şu an eşzamanlı bir istekte) kaydedildi: yeni kayıt yok,
          // var olan kaydın numarası ve ilk durumu döner (decisions §7, WSDL documentation).
          const existing = await repository.findByClientReferenceNo(clientReferenceNo);
          if (!existing) throw err;
          log.info({ clientReferenceNo, complaintNo: existing.complaintNo }, 'tekrarlanan referans, var olan kayıt dönüyor');
          return responseOf(existing);
        }
        if (field === 'complaintNo') {
          log.warn({ attempt }, 'complaintNo çakıştı, yeniden üretiliyor');
          continue;
        }
        throw err;
      }
    }
    throw new Error(`${MAX_NUMBER_ATTEMPTS} denemede benzersiz complaintNo üretilemedi`);
  }

  async function getComplaintStatus(args, log) {
    const { complaintNo } = args;
    if (typeof complaintNo !== 'string' || !COMPLAINT_NO_PATTERN.test(complaintNo)) {
      log.warn({ complaintNo }, 'geçersiz ihbar numarası');
      throw complaintFault('INVALID_REQUEST', 'complaintNo CMP-<yıl>-<8 karakter> biçiminde olmalı.');
    }
    const doc = await repository.findByComplaintNo(complaintNo);
    if (!doc) {
      log.info({ complaintNo }, 'ihbar bulunamadı');
      throw complaintFault('COMPLAINT_NOT_FOUND', 'Bu numarayla kayıtlı ihbar yok.');
    }
    log.info({ complaintNo, status: doc.status }, 'durum sorgulandı');
    return { status: doc.status, updatedAt: toXsdDateTime(doc.updatedAt) };
  }

  return {
    ComplaintService: {
      ComplaintPort: {
        CreateComplaint: operation('CreateComplaint', createComplaint),
        GetComplaintStatus: operation('GetComplaintStatus', getComplaintStatus),
      },
    },
  };
}
