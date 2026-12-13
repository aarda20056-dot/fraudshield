import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { createComplaintReader } from '../src/modules/complaints/reader.js';
import { createComplaintWriter } from '../src/modules/complaints/writer.js';
import { bearer, buildApp, USER_ID } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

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
    const reader = createComplaintReader(db);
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
    const calls = [];
    const soap = { async createComplaint(payload, context) {
      calls.push({ payload, context });
      if (calls.length === 1) throw new Error('Service unavailable');
      return { complaintNo: 'CMP-2026-AB12CD34', receivedAt: new Date(), rawSoapEnvelope: { request: '<request/>', response: '<response/>' } };
    } };
    const auditEntries = [];
    const store = { auditLogs: { insert: (entry) => auditEntries.push(entry) } };
    const app = buildApp({ complaintReader: createComplaintReader(db), complaintWriter: createComplaintWriter(db, soap, store) });
    const submit = () => request(app).post('/api/v1/complaints').set(bearer('user')).send({ messageId: messageId.toHexString() });
    const first = await submit();
    assert.equal(first.status, 502);
    assert.equal(first.body.code, 'COMPLAINT_SERVICE_UNAVAILABLE');
    const retries = await Promise.all([submit(), submit()]);
    assert.deepEqual(retries.map(({ status }) => status).sort(), [200, 409]);
    const successful = retries.find(({ status }) => status === 200);
    assert.equal(successful.body.id, first.body.details.complaintId);
    assert.equal(successful.body.complaintNo, 'CMP-2026-AB12CD34');
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].payload, calls[1].payload);
    assert.deepEqual(calls[1].payload, { clientReferenceNo: messageId.toHexString(), reportedNumber: sender, category: 'other', messageText: text, reporterId: USER_ID });
    assert.equal(calls[1].context.requestId, successful.headers['x-request-id']);
    const saved = await db.collection('complaints').findOne({ messageId, userId });
    assert.deepEqual(saved.statusHistory.map(({ status }) => status), ['pending', 'failed', 'pending', 'received']);
    assert.equal(saved.rawSoapEnvelope.response, '<response/>');
    assert.equal((await db.collection('reported_numbers').findOne({ number: sender })).reportCount, 1);
    assert.equal(auditEntries.length, 1);
  } finally {
    await close();
  }
});
