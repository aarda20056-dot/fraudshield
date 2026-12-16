import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { createMongoStore } from '../src/data/mongoStore.js';
import { createComplaintReader } from '../src/modules/complaints/reader.js';
import { createComplaintWriter } from '../src/modules/complaints/writer.js';
import { ComplaintFaultError, ComplaintTimeoutError, createComplaintSoapClient } from '../src/clients/complaintSoapClient.js';
import { startComplaintSoap } from './helpers/complaintSoapServer.js';
import { createComplaintRepository } from '../../services/complaint-soap/src/repository.js';
import { bearer, buildApp, USER_ID } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

test('a message without a sender returns the contract error without submitting a complaint', async () => {
  const messageId = new ObjectId();
  let soapCalls = 0;
  const db = { collection(name) {
    assert.equal(name, 'messages');
    return { async findOne(filter) {
      assert.equal(filter.messageId, undefined);
      assert.equal(filter._id.toHexString(), messageId.toHexString());
      assert.equal(filter.userId.toHexString(), USER_ID);
      return { sender: null };
    } };
  } };
  const soap = { async createComplaint() { soapCalls += 1; } };
  const store = createMemoryStore();
  const app = buildApp({ complaintWriter: createComplaintWriter(db, soap, store) });
  const response = await request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, 'MESSAGE_HAS_NO_SENDER');
  assert.equal(response.body.message, 'Gönderen bilgisi olmayan mesaj ihbar edilemez.');
  assert.deepEqual(response.body.details, { messageId: messageId.toHexString() });
  assert.equal(soapCalls, 0);
});

test('real SOAP service: unavailable submission retries with the same reference', async (t) => {
  const service = await startComplaintSoap();
  let listening = true;
  t.after(async () => { if (listening) await service.stop(); });
  const messageId = new ObjectId();
  const userId = new ObjectId(USER_ID);
  const message = { _id: messageId, userId, sender: '+905551234567', text: 'Deneme mesajı' };
  let reports = 0;
  const db = { collection(name) {
    if (name === 'messages') return { findOne: async (filter) =>
      filter._id.equals(messageId) && filter.userId.equals(userId) ? message : null };
    if (name === 'analysis_results') return { findOne: async () => ({ triggers: [] }) };
    if (name === 'reported_numbers') return { updateOne: async () => { reports += 1; } };
    throw new Error(`Unexpected collection: ${name}`);
  } };
  const store = createMemoryStore();
  const soap = createComplaintSoapClient({ endpoint: service.endpoint });
  const app = buildApp({ complaintReader: createComplaintReader(store), complaintWriter: createComplaintWriter(db, soap, store) });
  const submit = () => request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });

  await service.stop();
  listening = false;
  const first = await submit();
  assert.equal(first.status, 502);
  assert.equal(first.body.code, 'COMPLAINT_SERVICE_UNAVAILABLE');
  const failed = await store.complaints.get(USER_ID, first.body.details.complaintId);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.clientReferenceNo, messageId.toHexString());
  assert.equal(reports, 0);

  await service.start();
  listening = true;
  const retry = await submit();
  assert.equal(retry.status, 200);
  assert.equal(retry.body.id, failed.id);
  assert.match(retry.body.complaintNo, /^CMP-\d{4}-[A-Z0-9]{8}$/);
  const received = await store.complaints.get(USER_ID, failed.id);
  assert.equal(received.clientReferenceNo, failed.clientReferenceNo);
  assert.equal(received.status, 'received');
  assert.match(received.rawSoapEnvelope.request, /CreateComplaint/);
  assert.match(received.rawSoapEnvelope.response, /CreateComplaintResponse/);
  assert.equal(reports, 1);
  assert.equal((await submit()).status, 409);
  assert.equal(reports, 1);
});

test('real SOAP and MongoDB: failed complaint retries and both collections agree', { skip: !TEST_MONGO_URI }, async (t) => {
  const { db, close } = await openTestDatabase();
  t.after(close);
  const service = await startComplaintSoap({ repository: createComplaintRepository(db.collection('institution_complaints')) });
  let listening = true;
  t.after(async () => { if (listening) await service.stop(); });
  const userId = new ObjectId(USER_ID);
  const sender = '+905551234567';
  const { insertedId: messageId } = await db.collection('messages').insertOne({
    userId, text: 'Deneme mesajı', sender, channel: 'sms', createdAt: new Date(),
  });
  await db.collection('analysis_results').insertOne({
    userId, messageId, label: 'fraud', modelVersion: 'test', riskScore: 90, riskLevel: 'high',
    probabilities: { normal: 0, advertisement: 0, fraud: 1 }, steps: [], triggers: [], createdAt: new Date(),
  });
  const store = createMongoStore(db);
  const soap = createComplaintSoapClient({ endpoint: service.endpoint });
  const app = buildApp({ complaintReader: createComplaintReader(store), complaintWriter: createComplaintWriter(db, soap, store) });
  const submit = () => request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });

  await service.stop();
  listening = false;
  const first = await submit();
  assert.equal(first.status, 502);
  assert.equal(first.body.code, 'COMPLAINT_SERVICE_UNAVAILABLE');
  const failed = await db.collection('complaints').findOne({ userId, messageId });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.clientReferenceNo, messageId.toHexString());
  assert.equal(await db.collection('institution_complaints').countDocuments({}), 0);

  await service.start();
  listening = true;
  const retry = await submit();
  assert.equal(retry.status, 200);
  const saved = await db.collection('complaints').findOne({ userId, messageId });
  const institution = await db.collection('institution_complaints').findOne({ clientReferenceNo: messageId.toHexString() });
  assert.ok(institution);
  assert.equal(saved.clientReferenceNo, failed.clientReferenceNo);
  assert.equal(saved.complaintNo, institution.complaintNo);
  assert.equal(retry.body.complaintNo, institution.complaintNo);
  assert.deepEqual(saved.statusHistory.map(({ status }) => status), ['pending', 'failed', 'pending', 'received']);
  assert.match(saved.rawSoapEnvelope.request, /CreateComplaint/);
  assert.match(saved.rawSoapEnvelope.response, /CreateComplaintResponse/);
  assert.equal((await db.collection('reported_numbers').findOne({ number: sender })).reportCount, 1);
  assert.equal((await submit()).status, 409);
  assert.equal((await db.collection('reported_numbers').findOne({ number: sender })).reportCount, 1);
});

test('in-memory complaint reads use the records written through the store', async () => {
  const store = createMemoryStore();
  const reader = createComplaintReader(store);
  const other = new ObjectId().toHexString();
  const messageId = new ObjectId().toHexString();
  const at = new Date();
  const fields = { clientReferenceNo: messageId, reportedNumber: '+905551234567', category: 'other' };
  const { complaint } = await store.complaints.reserve(USER_ID, messageId, fields, at);
  const rawSoapEnvelope = { request: '<request/>', response: '<fault/>' };
  await store.complaints.finishSubmission(complaint.id, { status: 'failed', at, note: 'timeout', rawSoapEnvelope });

  const { items, total } = await reader.list(USER_ID, { page: 1, limit: 10 });
  assert.equal(total, 1);
  assert.equal(items[0].status, 'failed');
  assert.equal('rawSoapEnvelope' in items[0], false);
  assert.deepEqual((await reader.get(USER_ID, complaint.id)).rawSoapEnvelope, rawSoapEnvelope);
  assert.equal((await reader.list(other, { page: 1, limit: 10 })).total, 0);
  await assert.rejects(reader.get(other, complaint.id), { status: 404 });
});

test('complaints reads respect ownership and omit SOAP envelopes from lists', { skip: !TEST_MONGO_URI }, async () => {
  const { db, close } = await openTestDatabase();
  const owner = new ObjectId(USER_ID);
  const other = new ObjectId();
  const first = new ObjectId();
  const second = new ObjectId();
  const at = new Date('2026-12-01T00:00:00Z');
  const make = (userId, messageId) => ({
    userId, messageId, clientReferenceNo: messageId.toHexString(), category: 'other',
    reportedNumber: '+905551234567', complaintNo: null, status: 'failed',
    statusHistory: [{ status: 'failed', at }], rawSoapEnvelope: { request: '<request/>', response: '<response/>' },
    createdAt: at, updatedAt: at,
  });
  try {
    const message1 = new ObjectId();
    const message2 = new ObjectId();
    await db.collection('complaints').insertMany([
      { _id: first, ...make(owner, message1) },
      { _id: second, ...make(other, message2) },
    ]);
    const reader = createComplaintReader(createMongoStore(db));
    const app = buildApp({ complaintReader: reader });
    const list = await request(app).get('/api/v1/complaints?page=1&limit=10').set(bearer('user'));
    assert.equal(list.status, 200);
    assert.equal(list.body.total, 1);
    assert.equal(list.body.items[0].id, first.toHexString());
    assert.equal('rawSoapEnvelope' in list.body.items[0], false);
    const detail = await request(app).get(`/api/v1/complaints/${first}`).set(bearer('user'));
    assert.equal(detail.status, 200);
    assert.equal(detail.body.rawSoapEnvelope.request, '<request/>');
    assert.equal((await request(app).get(`/api/v1/complaints/${second}`).set(bearer('user'))).status, 404);
  } finally {
    await close();
  }
});

test('SOAP failure followed by competing retries keeps one complaint and report count', { skip: !TEST_MONGO_URI }, async () => {
  const { db, close } = await openTestDatabase();
  const userId = new ObjectId(USER_ID);
  const text = 'Deneme mesajı';
  const sender = '+905551234567';
  try {
    const { insertedId: messageId } = await db.collection('messages').insertOne({
      userId, text, sender, channel: 'sms', createdAt: new Date(),
    });
    await db.collection('analysis_results').insertOne({
      userId, messageId, label: 'fraud', modelVersion: 'test', riskScore: 90, riskLevel: 'high',
      probabilities: { normal: 0, advertisement: 0, fraud: 1 }, steps: [], createdAt: new Date(),
      triggers: [
        { term: 'kart', category: 'other', weight: 0.2 },
        { term: 'banka', category: 'bank-impersonation', weight: 0.9 },
      ],
    });
    const calls = [];
    const soap = { async createComplaint(payload, context) {
      calls.push({ payload, context });
      if (calls.length === 1) {
        throw Object.assign(new Error('Service unavailable'), {
          name: 'ComplaintServiceUnavailableError', rawSoapEnvelope: { request: '<first/>', response: null },
        });
      }
      return { complaintNo: 'CMP-2026-AB12CD34', receivedAt: new Date(), rawSoapEnvelope: { request: '<request/>', response: '<response/>' } };
    } };
    const store = createMongoStore(db);
    const app = buildApp({ complaintReader: createComplaintReader(store), complaintWriter: createComplaintWriter(db, soap, store) });
    const submit = () => request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });
    const first = await submit();
    assert.equal(first.status, 502);
    assert.equal(first.body.code, 'COMPLAINT_SERVICE_UNAVAILABLE');
    const failed = await store.complaints.get(USER_ID, first.body.details.complaintId);
    assert.equal(failed.status, 'failed');
    assert.deepEqual(failed.rawSoapEnvelope, { request: '<first/>', response: null });
    const retries = await Promise.all([submit(), submit()]);
    assert.deepEqual(retries.map(({ status }) => status).sort(), [200, 409]);
    const successful = retries.find(({ status }) => status === 200);
    assert.equal(successful.body.id, first.body.details.complaintId);
    assert.equal(successful.body.complaintNo, 'CMP-2026-AB12CD34');
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].payload, calls[1].payload);
    assert.deepEqual(calls[1].payload, {
      clientReferenceNo: messageId.toHexString(), reportedNumber: sender,
      category: 'bank-impersonation', messageText: text, reporterId: USER_ID,
    });
    assert.equal(calls[1].context.requestId, successful.headers['x-request-id']);
    const saved = await db.collection('complaints').findOne({ messageId, userId });
    assert.deepEqual(saved.statusHistory.map(({ status }) => status), ['pending', 'failed', 'pending', 'received']);
    assert.equal(saved.rawSoapEnvelope.response, '<response/>');
    assert.equal((await db.collection('reported_numbers').findOne({ number: sender })).reportCount, 1);
    assert.equal((await store.auditLogs.list()).length, 1);
  } finally {
    await close();
  }
});


for (const scenario of [
  { name: 'ComplaintFault', error: new ComplaintFaultError('INVALID_REQUEST', 'invalid', {
    rawSoapEnvelope: { request: '<request/>', response: '<fault/>' },
  }), status: 502, code: 'COMPLAINT_FAULT', faultCode: 'INVALID_REQUEST' },
  { name: 'SOAP timeout', error: new ComplaintTimeoutError(100, {
    rawSoapEnvelope: { request: '<request/>', response: null },
  }), status: 504, code: 'COMPLAINT_SERVICE_TIMEOUT' },
]) {
  test(`${scenario.name} returns the contract error, records failed, and retries the same reference`, async () => {
    const messageId = new ObjectId();
    const userId = new ObjectId(USER_ID);
    const message = { _id: messageId, userId, sender: '+905551234567', text: 'Deneme mesajı' };
    let reports = 0;
    const db = { collection(name) {
      if (name === 'messages') return { findOne: async (filter) =>
        filter._id.equals(messageId) && filter.userId.equals(userId) ? message : null };
      if (name === 'analysis_results') return { findOne: async () => ({ triggers: [] }) };
      if (name === 'reported_numbers') return { updateOne: async () => { reports += 1; } };
      throw new Error(`Unexpected collection: ${name}`);
    } };
    const calls = [];
    const soap = { async createComplaint(input) {
      calls.push(input);
      if (calls.length === 1) throw scenario.error;
      return { complaintNo: 'CMP-2026-ABCDEFGH', receivedAt: new Date(),
        rawSoapEnvelope: { request: '<retry/>', response: '<ok/>' } };
    } };
    const store = createMemoryStore();
    const app = buildApp({ complaintReader: createComplaintReader(store), complaintWriter: createComplaintWriter(db, soap, store) });
    const submit = () => request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });

    const first = await submit();
    assert.equal(first.status, scenario.status);
    assert.equal(first.body.code, scenario.code);
    if (scenario.faultCode) assert.equal(first.body.details.faultCode, scenario.faultCode);
    const failed = await store.complaints.get(USER_ID, first.body.details.complaintId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.clientReferenceNo, messageId.toHexString());
    assert.deepEqual(failed.rawSoapEnvelope, scenario.error.rawSoapEnvelope);
    assert.equal(reports, 0);

    const retry = await submit();
    assert.equal(retry.status, 200);
    assert.equal(retry.body.id, failed.id);
    assert.equal(retry.body.status, 'received');
    assert.equal(calls[1].clientReferenceNo, calls[0].clientReferenceNo);
    assert.equal(reports, 1);
  });
}
