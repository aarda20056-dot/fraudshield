// SOAP client of complaint-soap (K3-08) against the real service: the
// complaint-soap app runs in this process on a free port (test/helpers/
// complaintSoapServer.js) and the client generated from contracts/wsdl talks
// to it over HTTP. Down, slow and non-SOAP services are real sockets too.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import soap from 'soap';
import {
  ComplaintFaultError,
  ComplaintServiceUnavailableError,
  ComplaintSoapError,
  ComplaintTimeoutError,
  createComplaintSoapClient,
  endpointFor,
} from '../src/clients/complaintSoapClient.js';
import { startComplaintSoap } from './helpers/complaintSoapServer.js';

const COMPLAINT_NO = /^CMP-\d{4}-[A-Z0-9]{8}$/;
let refCounter = 0x51;
const complaintData = (overrides = {}) => ({
  clientReferenceNo: `6650a0000000000000000${(refCounter++).toString(16).padStart(3, '0')}`,
  reportedNumber: '+905550000123',
  messageText: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz.',
  category: 'credential-request',
  reporterId: '6650a0000000000000000001',
  ...overrides,
});

/** A server on a free port: (req, res) handler; returns { endpoint, close() }. */
async function rawServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    endpoint: `http://127.0.0.1:${server.address().port}/complaint`,
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

describe('complaintSoapClient against complaint-soap', () => {
  let service;
  let client;

  before(async () => {
    service = await startComplaintSoap();
    client = createComplaintSoapClient({ endpoint: service.endpoint });
  });
  after(async () => service.stop());

  test('createComplaint: CMP-<year>-<8> number, RECEIVED, and the raw envelopes of the call', async () => {
    const data = complaintData();
    const result = await client.createComplaint(data, { requestId: 'k3-08-create-1' });
    assert.match(result.complaintNo, COMPLAINT_NO);
    assert.equal(result.status, 'RECEIVED');
    assert.ok(result.receivedAt instanceof Date && !Number.isNaN(result.receivedAt.getTime()));
    assert.match(result.rawSoapEnvelope.request, /<(\w+:)?CreateComplaint\b/);
    assert.ok(result.rawSoapEnvelope.request.includes(data.clientReferenceNo));
    assert.ok(result.rawSoapEnvelope.response.includes(result.complaintNo));
    assert.equal(service.repository.docs.at(-1).clientReferenceNo, data.clientReferenceNo);
  });

  test('the request id reaches complaint-soap as X-Request-Id, so both logs carry it', async () => {
    const before = service.logLines.length;
    await client.createComplaint(complaintData(), { requestId: 'k3-08-log-match' });
    const lines = service.logLines.slice(before);
    assert.ok(lines.some((line) => line.requestId === 'k3-08-log-match'), JSON.stringify(lines));
  });

  test('the same clientReferenceNo twice returns the same complaint (a failed one can be retried)', async () => {
    const data = complaintData();
    const first = await client.createComplaint(data);
    const again = await client.createComplaint(data);
    assert.equal(again.complaintNo, first.complaintNo);
  });

  test('getComplaintStatus: the current status, updatedAt and the raw envelopes', async () => {
    const { complaintNo } = await client.createComplaint(complaintData());
    const result = await client.getComplaintStatus(complaintNo, { requestId: 'k3-08-status-1' });
    assert.equal(result.status, 'RECEIVED');
    assert.ok(result.updatedAt instanceof Date);
    assert.ok(result.rawSoapEnvelope.request.includes(complaintNo));
    assert.match(result.rawSoapEnvelope.response, /<(\w+:)?status>RECEIVED</);
  });

  test('a ComplaintFault becomes ComplaintFaultError with faultCode and both envelopes', async () => {
    const notFound = await client.getComplaintStatus('CMP-2026-00000000').catch((err) => err);
    assert.ok(notFound instanceof ComplaintFaultError);
    assert.ok(notFound instanceof ComplaintSoapError);
    assert.equal(notFound.faultCode, 'COMPLAINT_NOT_FOUND');
    assert.equal(typeof notFound.faultMessage, 'string');
    assert.ok(notFound.rawSoapEnvelope.request.includes('CMP-2026-00000000'));
    assert.match(notFound.rawSoapEnvelope.response, /ComplaintFault/);

    const invalid = await client.createComplaint(complaintData({ clientReferenceNo: 'not-hex' })).catch((err) => err);
    assert.ok(invalid instanceof ComplaintFaultError);
    assert.equal(invalid.faultCode, 'INVALID_REQUEST');
  });

  test('concurrent calls each get their own envelopes', async () => {
    const datas = Array.from({ length: 5 }, () => complaintData());
    const results = await Promise.all(datas.map((data) => client.createComplaint(data)));
    results.forEach((result, i) => {
      assert.ok(result.rawSoapEnvelope.request.includes(datas[i].clientReferenceNo));
      assert.ok(result.rawSoapEnvelope.response.includes(result.complaintNo));
    });
    assert.equal(new Set(results.map((r) => r.complaintNo)).size, 5);
  });
});

describe('complaintSoapClient when complaint-soap is not there', () => {
  test('no listener: ComplaintServiceUnavailableError, the request envelope kept, no response', async () => {
    const service = await startComplaintSoap();
    await service.stop();
    const client = createComplaintSoapClient({ endpoint: service.endpoint });
    const err = await client.getComplaintStatus('CMP-2026-00000000').catch((e) => e);
    assert.ok(err instanceof ComplaintServiceUnavailableError, err?.stack);
    assert.ok(err.rawSoapEnvelope.request.includes('CMP-2026-00000000'));
    assert.equal(err.rawSoapEnvelope.response, null);
  });

  test('no answer within the timeout: ComplaintTimeoutError', async () => {
    const silent = await rawServer(() => {});
    try {
      const client = createComplaintSoapClient({ endpoint: silent.endpoint, timeoutMs: 300 });
      const started = Date.now();
      const err = await client.getComplaintStatus('CMP-2026-00000000').catch((e) => e);
      assert.ok(err instanceof ComplaintTimeoutError, err?.stack);
      assert.ok(Date.now() - started < 2_000);
    } finally {
      await silent.close();
    }
  });

  test('a DNS lookup that outlasts the timeout is unavailable, not a service response timeout', async () => {
    const client = createComplaintSoapClient({
      endpoint: 'http://soap-test.invalid:8001/complaint',
      timeoutMs: 100,
      lookup: (_hostname, _options, callback) => {
        setTimeout(() => callback(Object.assign(new Error('DNS unavailable'), { code: 'EAI_AGAIN' })), 200);
      },
    });
    const err = await client.getComplaintStatus('CMP-2026-00000000').catch((e) => e);
    assert.ok(err instanceof ComplaintServiceUnavailableError, err?.stack);
    assert.equal(err.cause?.code, 'ECONNABORTED');
  });

  test('a resolved hostname whose service does not answer remains a timeout', async () => {
    const silent = await rawServer(() => {});
    try {
      const endpoint = silent.endpoint.replace('127.0.0.1', 'soap-test.invalid');
      const client = createComplaintSoapClient({
        endpoint,
        timeoutMs: 100,
        lookup: (_hostname, options, callback) => callback(null, options.all ? [{ address: '127.0.0.1', family: 4 }] : '127.0.0.1', 4),
      });
      const err = await client.getComplaintStatus('CMP-2026-00000000').catch((e) => e);
      assert.ok(err instanceof ComplaintTimeoutError, err?.stack);
    } finally {
      await silent.close();
    }
  });

  test('an HTTP answer that is not SOAP (a proxy 503) is ComplaintServiceUnavailableError', async () => {
    const proxy = await rawServer((req, res) => {
      res.writeHead(503, { 'Content-Type': 'text/html' });
      res.end('<html>Service Unavailable</html>');
    });
    try {
      const client = createComplaintSoapClient({ endpoint: proxy.endpoint });
      const err = await client.getComplaintStatus('CMP-2026-00000000').catch((e) => e);
      assert.ok(err instanceof ComplaintServiceUnavailableError, err?.stack);
      assert.match(err.rawSoapEnvelope.response, /Service Unavailable/);
    } finally {
      await proxy.close();
    }
  });

  test('a service that comes up later is reached by the same client, without a restart', async () => {
    const service = await startComplaintSoap();
    await service.stop();
    const client = createComplaintSoapClient({ endpoint: service.endpoint });
    assert.ok((await client.createComplaint(complaintData()).catch((e) => e)) instanceof ComplaintServiceUnavailableError);
    await service.start();
    try {
      const result = await client.createComplaint(complaintData());
      assert.match(result.complaintNo, COMPLAINT_NO);
    } finally {
      await service.stop();
    }
  });

  test('the client is built on first use, and a failed build is not cached', async () => {
    const service = await startComplaintSoap();
    try {
      let builds = 0;
      const createClient = (...args) => {
        builds += 1;
        return builds === 1 ? Promise.reject(new Error('WSDL not readable')) : soap.createClientAsync(...args);
      };
      const client = createComplaintSoapClient({ endpoint: service.endpoint, createClient });
      assert.equal(builds, 0, 'nothing is built when the gateway starts');
      assert.ok((await client.createComplaint(complaintData()).catch((e) => e)) instanceof ComplaintServiceUnavailableError);
      await client.createComplaint(complaintData());
      await client.createComplaint(complaintData());
      assert.equal(builds, 2, 'built again after the failure, then reused');
    } finally {
      await service.stop();
    }
  });
});

test('endpointFor puts /complaint on the COMPLAINT_SOAP_URL base', () => {
  assert.equal(endpointFor('http://complaint-soap:8001'), 'http://complaint-soap:8001/complaint');
  assert.equal(endpointFor('http://complaint-soap:8001/'), 'http://complaint-soap:8001/complaint');
});
