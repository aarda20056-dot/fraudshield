// ComplaintFault üreten tek yer. Bütün hatalar buradan geçer; böylece her Fault
// WSDL'deki biçimi (detail/ComplaintFault {code, message}) taşır.

export const COMPLAINT_NS = 'urn:fraudshield:complaint:v1';

// ComplaintFault.code → SOAP 1.1 faultcode (kim hatalı: çağıran mı, servis mi).
const FAULT_SIDE = {
  INVALID_REQUEST: 'Client',
  COMPLAINT_NOT_FOUND: 'Client',
  INTERNAL_ERROR: 'Server',
};

/**
 * soap paketinin tanıdığı Fault nesnesini kurar; servis metodu bunu `throw` eder.
 * statusCode verilmezse paket Fault'u HTTP 200 ile yollar; SOAP 1.1 kuralı 500'dür.
 * @param {'INVALID_REQUEST'|'COMPLAINT_NOT_FOUND'|'INTERNAL_ERROR'} code
 * @param {string} message Kullanıcıya gösterilebilir Türkçe cümle; iç ayrıntı taşımaz.
 */
export function complaintFault(code, message) {
  const side = FAULT_SIDE[code];
  if (!side) throw new Error(`Bilinmeyen ComplaintFault kodu: ${code}`);
  return {
    Fault: {
      faultcode: `soap:${side}`,
      faultstring: message,
      detail: {
        ComplaintFault: { attributes: { xmlns: COMPLAINT_NS }, code, message },
      },
      statusCode: 500,
    },
  };
}
