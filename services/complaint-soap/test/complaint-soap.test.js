// İskelet testleri: gerçek HTTP üzerinden, WSDL'den üretilen istemciyle ve ham zarfla.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import soap from 'soap';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { STUB_COMPLAINT_NO } from '../src/service.js';

let server;
let baseUrl;
let client;

before(async () => {
  const { app } = createApp({ logger: pino({ level: 'silent' }) });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  client = await soap.createClientAsync(config.wsdlPath, { endpoint: `${baseUrl}/complaint` });
});

after(() => new Promise((resolve) => server.close(resolve)));

const validComplaint = {
  clientReferenceNo: '6650a0000000000000000051',
  reportedNumber: '+905550000123',
  messageText: 'Hesabınız askıya alındı, şifrenizi giriniz.',
  category: 'credential-request',
  reporterId: '6650a0000000000000000001',
};

test('GET /health servis adını döner', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', service: 'complaint-soap' });
});

test('GET /complaint?wsdl sözleşme dosyasını yayımlar', async () => {
  const res = await fetch(`${baseUrl}/complaint?wsdl`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /targetNamespace="urn:fraudshield:complaint:v1"/);
  assert.match(body, /<wsdl:service name="ComplaintService">/);
});

test('CreateComplaint sabit complaintNo ve RECEIVED döner', async () => {
  const [result] = await client.CreateComplaintAsync(validComplaint);
  assert.equal(result.complaintNo, STUB_COMPLAINT_NO);
  assert.match(result.complaintNo, /^CMP-[0-9]{4}-[A-Z0-9]{8}$/);
  assert.equal(result.status, 'RECEIVED');
  assert.ok(result.receivedAt instanceof Date);
  assert.match(client.lastRequest, /<CreateComplaint xmlns="urn:fraudshield:complaint:v1">/);
  assert.match(client.lastResponse, /<CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">/);
});

test('GetComplaintStatus bilinen numara için durum döner', async () => {
  const [result] = await client.GetComplaintStatusAsync({ complaintNo: STUB_COMPLAINT_NO });
  assert.equal(result.status, 'RECEIVED');
  assert.ok(result.updatedAt instanceof Date);
});

test('GetComplaintStatus bilinmeyen numarada ComplaintFault fırlatır (HTTP 500)', async () => {
  await assert.rejects(client.GetComplaintStatusAsync({ complaintNo: 'CMP-2026-00000000' }), (err) => {
    const fault = err.root.Envelope.Body.Fault;
    assert.equal(fault.faultcode, 'soap:Client');
    assert.equal(fault.detail.ComplaintFault.code, 'COMPLAINT_NOT_FOUND');
    assert.equal(fault.detail.ComplaintFault.message, fault.faultstring);
    assert.equal(err.response.status, 500);
    return true;
  });
  assert.match(client.lastResponse, /<ComplaintFault xmlns="urn:fraudshield:complaint:v1">/);
});

test('ham zarf: text/xml ve SOAPAction başlığıyla POST çalışır (gövde ayrıştırıcı tuzağı)', async () => {
  const envelope =
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:c="urn:fraudshield:complaint:v1">' +
    `<soapenv:Body><c:GetComplaintStatus><c:complaintNo>${STUB_COMPLAINT_NO}</c:complaintNo></c:GetComplaintStatus></soapenv:Body>` +
    '</soapenv:Envelope>';
  const res = await fetch(`${baseUrl}/complaint`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset=utf-8',
      SOAPAction: '"urn:fraudshield:complaint:v1/GetComplaintStatus"',
      'X-Request-Id': 'test-request-id',
    },
    body: envelope,
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/xml/);
  assert.match(await res.text(), /<status>RECEIVED<\/status>/);
});

test('X-Request-Id başlığı servis loguna düşer', async () => {
  const lines = [];
  const logger = pino({ level: 'info' }, { write: (line) => lines.push(JSON.parse(line)) });
  const { app } = createApp({ logger });
  const s = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  try {
    const c = await soap.createClientAsync(config.wsdlPath, {
      endpoint: `http://127.0.0.1:${s.address().port}/complaint`,
    });
    c.addHttpHeader('X-Request-Id', '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c');
    await c.CreateComplaintAsync(validComplaint);
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
  const entry = lines.find((l) => l.operation === 'CreateComplaint');
  assert.equal(entry.requestId, '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c');
  assert.equal(entry.clientReferenceNo, validComplaint.clientReferenceNo);
});
