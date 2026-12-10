// complaints module, phase 1, tested in isolation: the app is built with
// this module only, so the registry and the other modules play no part.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { listOperations } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/complaints/index.js';
import createComplaintMock from '../../src/modules/complaints/mocks/createComplaint.json' with { type: 'json' };
import getComplaintMock from '../../src/modules/complaints/mocks/getComplaint.json' with { type: 'json' };
import listComplaintsMock from '../../src/modules/complaints/mocks/listComplaints.json' with { type: 'json' };
import { bearer, buildApp, loadContract, readPermissionTable, UUID_PATTERN } from '../helpers.js';

const modules = [{ name: 'complaints', createRouter }];
const app = buildApp({ modules });

const MESSAGE_ID = '6650a0000000000000000051';
const COMPLAINT_ID = '6650a0000000000000000121';
const BASE = '/api/v1/complaints';

const contract = loadContract();
const operations = listOperations(contract).filter((op) => op.tag === 'complaints');
const responseOf = (operationId, status) =>
  operations.find((op) => op.operationId === operationId).operation.responses[status].content[
    'application/json'
  ];

const calls = {
  createComplaint: () => request(app).post(BASE).send({ messageId: MESSAGE_ID }),
  listComplaints: () => request(app).get(BASE),
  getComplaint: () => request(app).get(`${BASE}/${COMPLAINT_ID}`),
};

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.match(res.body.requestId, UUID_PATTERN);
  assert.equal(res.headers['x-request-id'], res.body.requestId);
}

function assertValidationError(res, paths) {
  assertError(res, 400, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
}

function assertComplaint(complaint) {
  const schema = contract.components.schemas.Complaint;
  for (const field of schema.required) assert.ok(field in complaint, `${field} is present`);
  assert.match(complaint.id, /^[0-9a-f]{24}$/);
  assert.match(complaint.messageId, /^[0-9a-f]{24}$/);
  if (complaint.complaintNo !== null) assert.match(complaint.complaintNo, /^CMP-[0-9]{4}-[A-Z0-9]{8}$/);
  const statuses = contract.components.schemas.ComplaintStatus.enum;
  assert.ok(statuses.includes(complaint.status));
  assert.ok(complaint.statusHistory.length >= 1);
  for (const entry of complaint.statusHistory) {
    assert.deepEqual(Object.keys(entry).sort(), ['at', 'note', 'status']);
    assert.ok(statuses.includes(entry.status));
  }
  assert.equal(complaint.statusHistory.at(-1).status, complaint.status);
}

test('the module implements exactly the complaints operations of the contract', () => {
  assert.deepEqual(operations.map((op) => op.operationId).sort(), Object.keys(calls).sort());
  for (const op of operations) {
    assert.equal(op.operation['x-role'], 'user');
    assert.ok(readPermissionTable().user.includes(op.operation['x-permission']));
  }
});

test('the mock files equal the success examples of the contract', () => {
  assert.deepEqual(createComplaintMock, responseOf('createComplaint', '201').example);
  assert.deepEqual(listComplaintsMock, responseOf('listComplaints', '200').example);
  assert.deepEqual(getComplaintMock, responseOf('getComplaint', '200').example);
});

test('POST /complaints answers 201 with a Complaint', async () => {
  const res = await calls.createComplaint().set(bearer('user'));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(res.body, createComplaintMock);
  assertComplaint(res.body);
  assert.ok(!('rawSoapEnvelope' in res.body));
  assert.match(res.headers['x-request-id'], UUID_PATTERN);
});

test('POST /complaints validates the body', async () => {
  const post = (body) => request(app).post(BASE).set(bearer('user')).send(body);

  assertValidationError(await post({}), ['messageId']);
  assertValidationError(await post({ messageId: 'not-an-id' }), ['messageId']);
  assertValidationError(await post({ messageId: MESSAGE_ID.toUpperCase().replace(/0/g, 'A') }), ['messageId']);
  assertValidationError(await post({ messageId: `${MESSAGE_ID}0` }), ['messageId']);
  assertValidationError(await post({ messageId: 123 }), ['messageId']);
  assertValidationError(await post({ messageId: null }), ['messageId']);
  assertValidationError(await post({ messageId: MESSAGE_ID, reportedNumber: '+905550000123' }), [
    'reportedNumber',
  ]);

  const malformed = await request(app)
    .post(BASE)
    .set(bearer('user'))
    .set('Content-Type', 'application/json')
    .send('{"messageId":');
  assertError(malformed, 400, 'VALIDATION_ERROR');
});

test('GET /complaints returns the list envelope and reflects page and limit', async () => {
  const all = await calls.listComplaints().set(bearer('user'));
  assert.equal(all.status, 200);
  assert.deepEqual(all.body, listComplaintsMock);
  assert.deepEqual(Object.keys(all.body).sort(), ['items', 'limit', 'page', 'total']);
  for (const item of all.body.items) {
    assertComplaint(item);
    assert.ok(!('rawSoapEnvelope' in item), 'list items carry no raw SOAP envelope');
  }

  const second = await request(app).get(`${BASE}?page=2&limit=1`).set(bearer('user'));
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, {
    items: [listComplaintsMock.items[1]],
    page: 2,
    limit: 1,
    total: listComplaintsMock.items.length,
  });

  const pastTheEnd = await request(app).get(`${BASE}?page=9`).set(bearer('user'));
  assert.deepEqual(pastTheEnd.body.items, []);
  assert.equal(pastTheEnd.body.total, listComplaintsMock.items.length);
});

test('GET /complaints rejects page and limit values outside the contract', async () => {
  const get = (query) => request(app).get(`${BASE}?${query}`).set(bearer('user'));
  assertValidationError(await get('page=0'), ['page']);
  assertValidationError(await get('limit=101'), ['limit']);
  assertValidationError(await get('limit=abc'), ['limit']);
});

test('GET /complaints/{id} returns the detail with the raw SOAP envelopes', async () => {
  const res = await calls.getComplaint().set(bearer('user'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, getComplaintMock);
  assertComplaint(res.body);
  assert.deepEqual(Object.keys(res.body.rawSoapEnvelope).sort(), ['request', 'response']);
  assert.match(res.body.rawSoapEnvelope.request, /CreateComplaintRequest/);
});

test('GET /complaints/{id} answers 400 for an id that is not an ObjectId', async () => {
  for (const id of ['abc', '6650A0000000000000000121', `${COMPLAINT_ID}0`]) {
    assertError(await request(app).get(`${BASE}/${id}`).set(bearer('user')), 400, 'VALIDATION_ERROR');
  }
});

test('every operation requires a token', async () => {
  for (const call of Object.values(calls)) {
    assertError(await call(), 401, 'UNAUTHORIZED');
    const expired = await call().set(bearer('user', { expiresIn: -10 }));
    assertError(expired, 401, 'TOKEN_EXPIRED');
  }
});

test('every operation demands exactly its x-permission', async () => {
  for (const op of operations) {
    const permission = op.operation['x-permission'];
    const others = readPermissionTable().user.filter((name) => name !== permission);

    const without = buildApp({ modules, roles: { user: others } });
    const res = await requestOn(without, op.operationId).set(bearer('user'));
    assertError(res, 403, 'FORBIDDEN');
    assert.deepEqual(res.body.details, { permission });

    const only = buildApp({ modules, roles: { user: [permission] } });
    const allowed = await requestOn(only, op.operationId).set(bearer('user'));
    assert.equal(allowed.status, op.operationId === 'createComplaint' ? 201 : 200);
  }
});

test('the body is validated only after authentication and authorization', async () => {
  const anonymous = await request(app).post(BASE).send({});
  assertError(anonymous, 401, 'UNAUTHORIZED');

  const noPermissions = buildApp({ modules, roles: { user: [] } });
  assertError(await request(noPermissions).post(BASE).set(bearer('user')).send({}), 403, 'FORBIDDEN');
});

test('paths outside the module stay 404', async () => {
  assertError(await request(app).delete(`${BASE}/${COMPLAINT_ID}`).set(bearer('user')), 404, 'NOT_FOUND');
  assertError(await request(app).get('/api/v1/users/me').set(bearer('user')), 404, 'NOT_FOUND');
});

function requestOn(target, operationId) {
  if (operationId === 'createComplaint') return request(target).post(BASE).send({ messageId: MESSAGE_ID });
  if (operationId === 'listComplaints') return request(target).get(BASE);
  return request(target).get(`${BASE}/${COMPLAINT_ID}`);
}
