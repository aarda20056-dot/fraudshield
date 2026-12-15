/* eslint-disable no-console */
// K3-11 / Ölçüm 1: aynı ihbar verisinin JSON, SOAP zarfı ve Protobuf olarak bayt boyutu.
//
// Kullanım (depo kökünden, `npm ci` sonrası):
//   node docs/protocol-comparison/measure-size.mjs
//
// - Veri: sample-complaint.json (WSDL CreateComplaint alanları, docs/soap-examples.md örneği).
// - JSON: JSON.stringify (boşluksuz), UTF-8.
// - SOAP: `soap` 1.14.2 istemcisi contracts/wsdl/complaint.wsdl'den üretilir, CreateComplaint
//   çalışan complaint-soap'a (COMPLAINT_SOAP_URL, varsayılan http://localhost:8001/complaint)
//   gönderilir; istek için istemcinin gönderdiği `lastRequest`, yanıt için servisin döndürdüğü
//   `lastResponse` ölçülür. Servis kapalıysa istek zarfı yine ölçülür, yanıt satırı boş kalır.
//   clientReferenceNo sabit olduğundan betik yeniden koşulunca yeni kayıt açılmaz (servis
//   aynı complaintNo'yu döndürür).
// - Protobuf: complaint-measure.proto (yalnızca ölçüm amaçlı), protobufjs ile kodlanır.
// - HTTP başlıkları ve HTTP/2 çerçeveleri sayılmaz; yalnızca gövde (yük) ölçülür.
//   Karşılaştırma için gzip boyutu da verilir.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import protobuf from 'protobufjs';
import soap from 'soap';
import { HERE, REPO, SOAP_URL, machineInfo, writeOut } from './lib.mjs';

const sample = JSON.parse(readFileSync(join(HERE, 'sample-complaint.json'), 'utf8'));
const wsdl = join(REPO, 'contracts', 'wsdl', 'complaint.wsdl');

// --- SOAP: gerçek istemci, gerçek servis
const client = await soap.createClientAsync(wsdl, { endpoint: SOAP_URL });
let soapResponse = null;
let response = sample.response;
let soapError = null;
try {
  const [result] = await client.CreateComplaintAsync(sample.request);
  soapResponse = client.lastResponse;
  response = {
    complaintNo: result.complaintNo,
    status: result.status,
    // soap istemcisi xsd:dateTime alanını Date'e çevirir; zarftaki metin biçimine geri döndürülür.
    receivedAt: result.receivedAt instanceof Date ? result.receivedAt.toISOString().replace('.000Z', 'Z') : result.receivedAt,
  };
} catch (err) {
  soapError = err.message;
}
const soapRequest = client.lastRequest;

// --- Protobuf: geçici .proto
// keepCase: alan adları .proto'daki gibi (snake_case) kalsın.
const root = new protobuf.Root().loadSync(join(HERE, 'complaint-measure.proto'), { keepCase: true });
const Record = root.lookupType('fraudshield.measure.v1.ComplaintRecord');
const Receipt = root.lookupType('fraudshield.measure.v1.ComplaintReceipt');
const pbRequest = Buffer.from(
  Record.encode(
    Record.fromObject({
      client_reference_no: sample.request.clientReferenceNo,
      reported_number: sample.request.reportedNumber,
      message_text: sample.request.messageText,
      category: sample.request.category,
      reporter_id: sample.request.reporterId,
    }),
  ).finish(),
);
const pbResponse = Buffer.from(
  Receipt.encode(
    Receipt.fromObject({ complaint_no: response.complaintNo, status: response.status, received_at: response.receivedAt }),
  ).finish(),
);

// --- JSON
const jsonRequest = Buffer.from(JSON.stringify(sample.request), 'utf8');
const jsonResponse = Buffer.from(JSON.stringify(response), 'utf8');

// Doğruluk denetimi: Protobuf geri çözülünce aynı veriyi vermeli.
const back = Record.toObject(Record.decode(pbRequest));
if (back.message_text !== sample.request.messageText || back.reporter_id !== sample.request.reporterId) throw new Error('Protobuf geri çözme tutmadı');

const size = (buf) => (buf ? { bytes: buf.length, gzipBytes: gzipSync(buf, { level: 9 }).length } : null);
const toBuf = (s) => (s ? Buffer.from(s, 'utf8') : null);
const result = {
  machine: machineInfo(),
  conditions: {
    payload: 'sample-complaint.json (5 alanlı ihbar isteği, 3 alanlı alındı yanıtı)',
    messageTextChars: sample.request.messageText.length,
    messageTextUtf8Bytes: Buffer.byteLength(sample.request.messageText, 'utf8'),
    soapEndpoint: SOAP_URL,
    soapError,
    note: 'Yalnızca gövde; HTTP başlıkları ve HTTP/2 çerçeveleri dahil değil.',
  },
  request: { json: size(jsonRequest), soap: size(toBuf(soapRequest)), protobuf: size(pbRequest) },
  response: { json: size(jsonResponse), soap: size(toBuf(soapResponse)), protobuf: size(pbResponse) },
};

writeOut('samples/complaint-request.json', jsonRequest);
writeOut('samples/complaint-request.soap.xml', soapRequest ?? '');
writeOut('samples/complaint-request.pb', pbRequest);
writeOut('samples/complaint-request.pb.hex.txt', `${pbRequest.toString('hex').replace(/(.{64})/g, '$1\n')}\n`);
writeOut('samples/complaint-response.json', jsonResponse);
if (soapResponse) writeOut('samples/complaint-response.soap.xml', soapResponse);
writeOut('samples/complaint-response.pb', pbResponse);
writeOut('samples/complaint-response.pb.hex.txt', `${pbResponse.toString('hex')}\n`);
writeOut('results/size.json', `${JSON.stringify(result, null, 2)}\n`);

console.table({
  'istek JSON': result.request.json,
  'istek SOAP': result.request.soap,
  'istek Protobuf': result.request.protobuf,
  'yanıt JSON': result.response.json,
  'yanıt SOAP': result.response.soap,
  'yanıt Protobuf': result.response.protobuf,
});
if (soapError) console.log('SOAP çağrısı başarısız:', soapError);
