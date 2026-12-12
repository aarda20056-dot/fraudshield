import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { createComplaintReader } from '../src/modules/complaints/reader.js';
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
