/* eslint-disable no-console */
// K3-11 / Ölçüm 3: aynı geçersiz istek ("mesaj metni boş") üç protokolde nasıl hata verir.
//
// Kullanım (depo kökünden, `npm ci` sonrası):
//   node docs/protocol-comparison/capture-errors.mjs
//
//   REST  POST /api/v1/messages/analyze  {"text": "", "channel": "sms"}  -> 400 VALIDATION_ERROR
//   SOAP  CreateComplaint, messageText boş                              -> HTTP 500, ComplaintFault INVALID_REQUEST
//   gRPC  ClassifyMessage, text boş                                     -> INVALID_ARGUMENT
//
// Çıktılar errors/ altına yazılır. Bir servis ulaşılamazsa o satır "unreachable" olarak yazılır.
// REST için geçici bir kullanıcı açılır (bkz. lib.mjs); belirteç çıktıya yazılmaz.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { GATEWAY_URL, HERE, ML_ADDRESS, REPO, SOAP_URL, loginTemporaryUser, machineInfo, writeOut } from './lib.mjs';

const sample = JSON.parse(readFileSync(join(HERE, 'sample-complaint.json'), 'utf8')).request;
const summary = { machine: machineInfo(), scenario: 'mesaj metni boş', rest: null, soap: null, grpc: null };

// --- REST
try {
  const token = await loginTemporaryUser();
  const res = await fetch(`${GATEWAY_URL}/api/v1/messages/analyze`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '', channel: 'sms' }),
  });
  const body = await res.json();
  const out = {
    request: 'POST /api/v1/messages/analyze  {"text":"","channel":"sms"}',
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type'), 'x-request-id': res.headers.get('x-request-id') },
    body,
  };
  writeOut('errors/rest-400-validation-error.json', `${JSON.stringify(out, null, 2)}\n`);
  summary.rest = { status: res.status, code: body.code };
} catch (err) {
  summary.rest = { unreachable: err.message };
}

// --- SOAP (ham zarf; istemci kütüphanesi araya girmez)
const envelope =
  '<?xml version="1.0" encoding="utf-8"?>\n<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Body>\n' +
  '    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">\n' +
  `      <clientReferenceNo>${sample.clientReferenceNo}</clientReferenceNo>\n` +
  `      <reportedNumber>${sample.reportedNumber}</reportedNumber>\n` +
  '      <messageText></messageText>\n' +
  `      <category>${sample.category}</category>\n` +
  `      <reporterId>${sample.reporterId}</reporterId>\n` +
  '    </CreateComplaint>\n  </soap:Body>\n</soap:Envelope>\n';
try {
  const res = await fetch(SOAP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '"urn:fraudshield:complaint:v1/CreateComplaint"' },
    body: envelope,
  });
  const text = await res.text();
  writeOut('errors/soap-invalid-request.request.xml', envelope);
  writeOut('errors/soap-invalid-request.response.xml', `${text}\n<!-- HTTP ${res.status} ${res.headers.get('content-type')} -->\n`);
  summary.soap = { status: res.status, code: /<code>([^<]+)<\/code>/.exec(text)?.[1] ?? null };
} catch (err) {
  summary.soap = { unreachable: err.message };
}

// --- gRPC
const def = loadSync(join(REPO, 'contracts', 'proto', 'classifier.proto'), { keepCase: true, enums: String, defaults: true });
const { ClassifierService } = grpc.loadPackageDefinition(def).fraudshield.v1;
const client = new ClassifierService(ML_ADDRESS, grpc.credentials.createInsecure(), { 'grpc.enable_retries': 0 });
const request = { message_id: 'k3-11-invalid-0001', text: '', sender: sample.reportedNumber, channel: 'sms' };
const grpcOut = await new Promise((resolve) => {
  client.ClassifyMessage(request, { deadline: Date.now() + 2_000 }, (err, res) => {
    if (!err) return resolve({ unexpectedOk: res });
    resolve({ code: err.code, codeName: grpc.status[err.code], details: err.details });
  });
});
client.close();
writeOut('errors/grpc-invalid-argument.json', `${JSON.stringify({ address: ML_ADDRESS, rpc: 'fraudshield.v1.ClassifierService/ClassifyMessage', request, status: grpcOut }, null, 2)}\n`);
summary.grpc = grpcOut;

writeOut('results/errors.json', `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
