// Servis testleri: gerçek HTTP üzerinden, WSDL'den üretilen istemciyle ve ham zarfla.
// Veritabanı yerine bellekteki depo kullanılır (test/helpers/memory-repository.js).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import soap from 'soap';
import pino from 'pino';
import { createApp, redactEnvelope } from '../src/app.js';
import { config } from '../src/config.js';
import { CATEGORY, CLIENT_REFERENCE_NO } from '../src/validation.js';
import { createMemoryRepository } from './helpers/memory-repository.js';

const silent = pino({ level: 'silent' });
const FIXED_NOW = new Date('2026-12-09T09:20:01.000Z');

const validComplaint = {
  clientReferenceNo: '6650a0000000000000000051',
  reportedNumber: '+905550000123',
  messageText: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz. Acil!',
  category: 'credential-request',
  reporterId: '6650a0000000000000000001',
};

/** Verilen bağımlılıklarla sunucu açar; {baseUrl, client, close} döner. */
async function startServer(deps) {
  const { app } = createApp({ logger: silent, ...deps });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const client = await soap.createClientAsync(config.wsdlPath, { endpoint: `${baseUrl}/complaint` });
  return { baseUrl, client, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** ComplaintFault'u açar ve HTTP 500 olduğunu doğrular. */
function faultOf(err) {
  assert.equal(err.response.status, 500);
  const fault = err.root.Envelope.Body.Fault;
  return { faultcode: fault.faultcode, faultstring: fault.faultstring, ...fault.detail.ComplaintFault };
}

let repository;
let srv;

before(async () => {
  repository = createMemoryRepository();
  srv = await startServer({ repository });
});
after(() => srv.close());
beforeEach(() => {
  repository.docs.length = 0;
});

// ---------- HTTP ----------

test('GET /health veritabanı ayaktayken 200, değilken 503 döner', async () => {
  const ok = await fetch(`${srv.baseUrl}/health`);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { status: 'ok', service: 'complaint-soap', mongo: 'up' });

  const down = await startServer({
    repository: createMemoryRepository(),
    checkDatabase: async () => {
      throw new Error('bağlantı yok');
    },
  });
  try {
    const res = await fetch(`${down.baseUrl}/health`);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).mongo, 'down');
  } finally {
    await down.close();
  }
});

test('GET /complaint?wsdl sözleşme dosyasını yayımlar', async () => {
  const res = await fetch(`${srv.baseUrl}/complaint?wsdl`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /targetNamespace="urn:fraudshield:complaint:v1"/);
  assert.match(body, /<wsdl:service name="ComplaintService">/);
});

test('WSDL desenleri servis doğrulamasıyla aynıdır (ClientReferenceNo, Category)', () => {
  const wsdl = readFileSync(config.wsdlPath, 'utf8');
  const patternOf = (type) => {
    const block = new RegExp(`<xsd:simpleType name="${type}">[\\s\\S]*?</xsd:simpleType>`).exec(wsdl);
    assert.ok(block, `${type} tipi WSDL'de yok`);
    const pattern = /<xsd:pattern value="([^"]+)"\/>/.exec(block[0]);
    assert.ok(pattern, `${type} tipinde xsd:pattern yok`);
    return pattern[1];
  };
  // XSD deseni değerin tamamıyla eşleşir; JavaScript karşılığı ^...$ ile sarılmış hâlidir.
  assert.equal(`^${patternOf('ClientReferenceNo')}$`, CLIENT_REFERENCE_NO.source);
  assert.equal(`^${patternOf('Category')}$`, CATEGORY.source);
});

// ---------- CreateComplaint ----------

test('CreateComplaint geçerli ihbarı kaydeder, CMP numarası ve RECEIVED döner', async () => {
  const [result] = await srv.client.CreateComplaintAsync(validComplaint);
  assert.match(result.complaintNo, /^CMP-\d{4}-[A-Z0-9]{8}$/);
  assert.equal(result.complaintNo.slice(4, 8), String(new Date().getUTCFullYear()));
  assert.equal(result.status, 'RECEIVED');
  assert.ok(result.receivedAt instanceof Date);

  assert.equal(repository.docs.length, 1);
  const [doc] = repository.docs;
  assert.equal(doc.complaintNo, result.complaintNo);
  assert.equal(doc.messageText, validComplaint.messageText);
  assert.equal(doc.status, 'RECEIVED');
  assert.ok(doc.receivedAt instanceof Date, 'tarih metin değil Date olarak yazılır');
  assert.equal(doc.updatedAt.getTime(), doc.receivedAt.getTime());
  assert.match(srv.client.lastResponse, /<CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">/);
});

test('CreateComplaint eksik alanda INVALID_REQUEST (soap:Client) döner ve kayıt açmaz', async () => {
  const partial = { ...validComplaint };
  delete partial.messageText;
  delete partial.category;
  await assert.rejects(srv.client.CreateComplaintAsync(partial), (err) => {
    const f = faultOf(err);
    assert.equal(f.code, 'INVALID_REQUEST');
    assert.equal(f.faultcode, 'soap:Client');
    assert.match(f.message, /messageText: zorunlu/);
    assert.match(f.message, /category: zorunlu/);
    return true;
  });
  assert.equal(repository.docs.length, 0);
});

test('CreateComplaint alan kısıtlarını uygular (uzunluk, referans ve kategori biçimi)', async () => {
  const cases = [
    [{ messageText: 'a'.repeat(2001) }, /messageText: 1-2000 karakter olmalı/],
    // soap paketi yalnızca boşluktan oluşan öğeyi hiç gelmemiş sayar; sonuç yine INVALID_REQUEST.
    [{ messageText: '   ' }, /messageText: (zorunlu|boş olamaz)/],
    [{ clientReferenceNo: 'REF-1' }, /clientReferenceNo: 24 karakterlik onaltılık kimlik olmalı/],
    [{ category: 'Kimlik Avı' }, /category: küçük harf, rakam ve tireden oluşmalı/],
    [{ reportedNumber: 'x'.repeat(255) }, /reportedNumber: 1-254 karakter olmalı/],
  ];
  for (const [override, expected] of cases) {
    await assert.rejects(srv.client.CreateComplaintAsync({ ...validComplaint, ...override }), (err) => {
      const f = faultOf(err);
      assert.equal(f.code, 'INVALID_REQUEST');
      assert.match(f.message, expected);
      return true;
    });
  }
  // Sınırda olanlar geçer: 2000 karakter (çok baytlı harflerle de) kabul edilir.
  const [ok] = await srv.client.CreateComplaintAsync({ ...validComplaint, messageText: 'ş'.repeat(2000) });
  assert.equal(ok.status, 'RECEIVED');
});

test('aynı clientReferenceNo ikinci kez gelince yeni kayıt açılmaz, aynı complaintNo döner', async () => {
  const [first] = await srv.client.CreateComplaintAsync(validComplaint);
  const [second] = await srv.client.CreateComplaintAsync({ ...validComplaint, messageText: 'farklı metin' });
  assert.equal(second.complaintNo, first.complaintNo);
  assert.equal(second.status, first.status);
  assert.equal(second.receivedAt.getTime(), first.receivedAt.getTime());
  assert.equal(repository.docs.length, 1);
  assert.equal(repository.docs[0].messageText, validComplaint.messageText, 'ilk kayıt değişmez');
});

test('aynı referansla eşzamanlı iki istek tek kayıt ve aynı numarayı verir', async () => {
  const results = await Promise.all([
    srv.client.CreateComplaintAsync(validComplaint),
    srv.client.CreateComplaintAsync(validComplaint),
  ]);
  const numbers = results.map(([r]) => r.complaintNo);
  assert.equal(numbers[0], numbers[1]);
  assert.equal(repository.docs.length, 1);
});

test('complaintNo çakışırsa yeni numara üretilir', async () => {
  const repo = createMemoryRepository();
  repo.docs.push({ ...validComplaint, clientReferenceNo: 'aaaaaaaaaaaaaaaaaaaaaaaa', complaintNo: 'CMP-2026-AAAAAAAA', status: 'RECEIVED', receivedAt: FIXED_NOW, updatedAt: FIXED_NOW });
  const numbers = ['CMP-2026-AAAAAAAA', 'CMP-2026-AAAAAAAA', 'CMP-2026-BBBBBBBB'];
  const { createComplaintService } = await import('../src/service.js');
  const service = createComplaintService({ logger: silent, repository: repo, now: () => FIXED_NOW, nextComplaintNo: () => numbers.shift() });
  const result = await service.ComplaintService.ComplaintPort.CreateComplaint(validComplaint);
  assert.equal(result.complaintNo, 'CMP-2026-BBBBBBBB');
  assert.equal(result.receivedAt, '2026-12-09T09:20:01Z');
  assert.equal(repo.docs.length, 2);
});

test('beklenmeyen hata INTERNAL_ERROR (soap:Server) olur, iç ayrıntı sızmaz', async () => {
  const lines = [];
  const logger = pino({ level: 'error' }, { write: (line) => lines.push(JSON.parse(line)) });
  const broken = createMemoryRepository();
  broken.insert = async () => {
    throw new Error('MongoServerSelectionError: connect ECONNREFUSED 10.0.0.5:27017');
  };
  const s = await startServer({ repository: broken, logger });
  try {
    await assert.rejects(s.client.CreateComplaintAsync(validComplaint), (err) => {
      const f = faultOf(err);
      assert.equal(f.code, 'INTERNAL_ERROR');
      assert.equal(f.faultcode, 'soap:Server');
      assert.doesNotMatch(s.client.lastResponse, /ECONNREFUSED|10\.0\.0\.5|Mongo/);
      return true;
    });
  } finally {
    await s.close();
  }
  assert.match(lines[0].err.message, /ECONNREFUSED/, 'ayrıntı yalnızca loga yazılır');
});

// ---------- GetComplaintStatus ----------

test('GetComplaintStatus kayıttaki durumu ve updatedAt değerini döner', async () => {
  const [created] = await srv.client.CreateComplaintAsync(validComplaint);
  repository.docs[0].status = 'IN_REVIEW';
  repository.docs[0].updatedAt = new Date('2026-12-09T09:21:00Z');
  const [result] = await srv.client.GetComplaintStatusAsync({ complaintNo: created.complaintNo });
  assert.equal(result.status, 'IN_REVIEW');
  assert.equal(result.updatedAt.toISOString(), '2026-12-09T09:21:00.000Z');
});

test('GetComplaintStatus bilinmeyen numarada COMPLAINT_NOT_FOUND döner', async () => {
  await assert.rejects(srv.client.GetComplaintStatusAsync({ complaintNo: 'CMP-2026-00000000' }), (err) => {
    const f = faultOf(err);
    assert.equal(f.code, 'COMPLAINT_NOT_FOUND');
    assert.equal(f.faultcode, 'soap:Client');
    assert.equal(f.message, f.faultstring);
    return true;
  });
  assert.match(srv.client.lastResponse, /<ComplaintFault xmlns="urn:fraudshield:complaint:v1">/);
});

test('GetComplaintStatus biçimi bozuk numarada INVALID_REQUEST döner', async () => {
  await assert.rejects(srv.client.GetComplaintStatusAsync({ complaintNo: 'cmp-26-1' }), (err) => {
    assert.equal(faultOf(err).code, 'INVALID_REQUEST');
    return true;
  });
});

// ---------- Zarf ve log ----------

test('ham zarf: text/xml ve SOAPAction başlığıyla POST çalışır (gövde ayrıştırıcı tuzağı)', async () => {
  const [created] = await srv.client.CreateComplaintAsync(validComplaint);
  const envelope =
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:c="urn:fraudshield:complaint:v1">' +
    `<soapenv:Body><c:GetComplaintStatus><c:complaintNo>${created.complaintNo}</c:complaintNo></c:GetComplaintStatus></soapenv:Body>` +
    '</soapenv:Envelope>';
  const res = await fetch(`${srv.baseUrl}/complaint`, {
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

test('X-Request-Id loga düşer; mesaj metni info logunda yer almaz', async () => {
  const lines = [];
  const logger = pino({ level: 'info' }, { write: (line) => lines.push(line) });
  const s = await startServer({ repository: createMemoryRepository(), logger });
  try {
    s.client.addHttpHeader('X-Request-Id', '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c');
    await s.client.CreateComplaintAsync(validComplaint);
  } finally {
    await s.close();
  }
  const entry = lines.map((l) => JSON.parse(l)).find((l) => l.operation === 'CreateComplaint');
  assert.equal(entry.requestId, '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c');
  assert.equal(entry.clientReferenceNo, validComplaint.clientReferenceNo);
  assert.ok(!lines.join('').includes('askıya alınmıştır'), 'mesaj metni loga yazılmaz');
});

test('debug zarf logunda messageText kısaltılır', () => {
  const long = 'Ş'.repeat(100);
  const xml = `<c:CreateComplaint><c:messageText>${long}</c:messageText><c:category>x</c:category></c:CreateComplaint>`;
  const out = redactEnvelope(xml);
  assert.match(out, /<c:messageText>Ş{40}… \(100 karakter\)<\/c:messageText>/);
  assert.match(out, /<c:category>x<\/c:category>/);
  assert.equal(redactEnvelope('<messageText>kısa</messageText>'), '<messageText>kısa</messageText>');
});
