// ComplaintService → ComplaintPort → operasyonlar. Adlar WSDL'deki service, port ve
// operation adlarıyla harfi harfine aynı olmalıdır; soap paketi isteği bu adlarla eşler.
//
// K3-03 (iskelet): zarf ve sözleşme gerçek, yanıttaki veri sabittir. Kayıt, doğrulama ve
// durum zamanlayıcısı K3-05'te gelir.
import { complaintFault } from './fault.js';

export const STUB_COMPLAINT_NO = 'CMP-2026-STUB0001';
export const STUB_RECEIVED_AT = '2026-01-01T09:00:00Z';

export function createComplaintService({ logger }) {
  return {
    ComplaintService: {
      ComplaintPort: {
        CreateComplaint(args, _callback, _headers, req) {
          logger.info(
            {
              requestId: req?.headers?.['x-request-id'],
              operation: 'CreateComplaint',
              clientReferenceNo: args?.clientReferenceNo,
            },
            'sabit yanıt dönüyor',
          );
          return { complaintNo: STUB_COMPLAINT_NO, status: 'RECEIVED', receivedAt: STUB_RECEIVED_AT };
        },

        GetComplaintStatus(args, _callback, _headers, req) {
          const complaintNo = args?.complaintNo;
          const found = complaintNo === STUB_COMPLAINT_NO;
          logger.info(
            { requestId: req?.headers?.['x-request-id'], operation: 'GetComplaintStatus', complaintNo, found },
            found ? 'sabit yanıt dönüyor' : 'ComplaintFault dönüyor',
          );
          if (!found) throw complaintFault('COMPLAINT_NOT_FOUND', 'Bu numarayla kayıtlı ihbar yok.');
          return { status: 'RECEIVED', updatedAt: STUB_RECEIVED_AT };
        },
      },
    },
  };
}
