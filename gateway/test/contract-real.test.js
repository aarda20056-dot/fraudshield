// Contract conformance with the real handlers (K2-10).
//
// contract.test.js builds the gateway without a database, so the messages and
// complaints modules answer from their mock files there. This file runs the 14
// operations of the auth, messages and complaints groups the way server.js
// wires them: MongoDB (test database with Kişi 4's validators), the real
// analysis flow behind a gRPC classifier, the real complaint-soap service over
// HTTP, and stand-ins only for link-check and notification. Every success
// body goes through the response validator of contract.test.js, and three
// points the schema alone does not pin down are checked explicitly:
//   - list operations return { items, page, limit, total } and reflect page/limit
//   - steps[].name holds only the documented step names, in flow order
//   - rawSoapEnvelope appears in GET /complaints/{id} only
//
// Needs TEST_MONGO_URI (see test/mongo.js); skipped without it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as grpc from '@grpc/grpc-js';
import dbModels from '@fraudshield/db-models';
import express from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import request from 'supertest';
import { ClassifierService, createClassifierClient } from '../src/clients/classifierClient.js';
import { createComplaintSoapClient } from '../src/clients/complaintSoapClient.js';
import { createLinkCheckClient } from '../src/clients/linkCheckClient.js';
import { createRiskNotifier } from '../src/clients/notificationClient.js';
import { createMongoStore } from '../src/data/mongoStore.js';
import { listOperations } from '../src/lib/openapi.js';
import { createComplaintReader } from '../src/modules/complaints/reader.js';
import { createComplaintWriter } from '../src/modules/complaints/writer.js';
import { createAnalyzer } from '../src/modules/messages/analysis.js';
import { createHistory } from '../src/modules/messages/history.js';
import { startComplaintSoap } from './helpers/complaintSoapServer.js';
import { buildApp, CONTRACT_PATH, createMemoryLogger, loadContract } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

const GROUPS = new Set(['auth', 'messages', 'complaints']);
const STEP_ORDER = ['classify', 'link_check', 'reported_number', 'persist', 'notify'];
const MALICIOUS_URL = 'https://kargo-teslimat.example/odeme';
const SENDER = '+905321112233';

const skip = !TEST_MONGO_URI;

let database;
let grpcServer;
let classifier;
let soap;
let app;
const responseErrors = [];
const exercised = new Set();

before(async () => {
  if (skip) return;
  database = await openTestDatabase();
  const { db } = database;
  const { logger } = createMemoryLogger();

  grpcServer = new grpc.Server();
  grpcServer.addService(ClassifierService.service, {
    classifyMessage(call, callback) {
      callback(null, {
        label: 'LABEL_FRAUD', risk_score: 55, model_version: 'contract-test',
        probabilities: { normal: 0.2, advertisement: 0.05, fraud: 0.75 },
        triggers: [{ term: 'ödeme', category: 'credential-request', weight: 0.6, pattern_code: 'CRED-001' }],
      });
    },
  });
  const port = await new Promise((resolve, reject) => {
    grpcServer.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, value) =>
      err ? reject(err) : resolve(value));
  });
  classifier = createClassifierClient({ address: `127.0.0.1:${port}`, logger, catalog: { patternId: () => null } });

  const internal = 'https://internal.example';
  const linkCheck = createLinkCheckClient({
    baseUrl: internal,
    fetch: async (_, init) => Response.json({
      results: JSON.parse(init.body).urls.map((url) => ({ url, verdict: 'malicious', source: 'safe_browsing' })),
    }),
  });
  const notify = createRiskNotifier(internal, async () => Response.json({ notificationIds: [], recipientCount: 1 }));

  soap = await startComplaintSoap();
  const store = createMongoStore(db);
  const analyze = createAnalyzer({
    db, store, classifier, linkCheck, notify,
    catalog: { thresholds: async () => ({ medium: 40, high: 70 }) },
    recordAnalysisStats: dbModels.createStatsRecorder(db),
  });
  const gateway = buildApp({
    store,
    analyze,
    history: createHistory(db),
    complaintReader: createComplaintReader(store),
    complaintWriter: createComplaintWriter(db, createComplaintSoapClient({ endpoint: soap.endpoint }), store),
  });

  // Same validator setup as contract.test.js: violations are collected, not thrown.
  app = express();
  app.use(OpenApiValidator.middleware({
    apiSpec: CONTRACT_PATH,
    validateRequests: false,
    validateSecurity: false,
    ignoreUndocumented: true,
    validateResponses: {
      onError: (err, body, req) => responseErrors.push(`${req.method} ${req.originalUrl}: ${err.message}`),
    },
  }));
  app.use(gateway);
});

after(async () => {
  if (skip) return;
  classifier?.close();
  grpcServer?.forceShutdown();
  await soap?.stop();
  await database?.close();
});

// Sends a request and checks the status and that the body matched the contract.
// `operation` is the contract's path template, recorded for the coverage test.
async function call(method, operation, path, { token, body, status }) {
  exercised.add(`${method.toUpperCase()} ${operation}`);
  const before = responseErrors.length;
  let req = request(app)[method](`/api/v1${path}`);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  const response = await (body === undefined ? req : req.send(body));
  assert.equal(response.status, status, `${method.toUpperCase()} ${path}: ${JSON.stringify(response.body)}`);
  assert.deepEqual(responseErrors.slice(before), [], `${method.toUpperCase()} ${path} breaks the contract`);
  return response.body;
}

function assertEnvelope(body, { page, limit }) {
  assert.deepEqual(Object.keys(body).sort(), ['items', 'limit', 'page', 'total']);
  assert.equal(body.page, page);
  assert.equal(body.limit, limit);
  assert.ok(body.items.length <= limit);
  assert.ok(body.total >= body.items.length);
}

test('auth, messages and complaints answer with contract-conformant bodies from the real handlers', { skip }, async () => {
  const email = 'contract.real@example.com';
  const password = 'Sozlesme-2026';

  // auth
  const user = await call('post', '/auth/register', '/auth/register', { body: { email, password, fullName: 'Sözleşme Deneme' }, status: 201 });
  assert.equal(user.email, email);
  const login = await call('post', '/auth/login', '/auth/login', { body: { email, password, deviceId: 'contract-test' }, status: 200 });
  const refreshed = await call('post', '/auth/refresh', '/auth/refresh', { body: { refreshToken: login.refreshToken }, status: 200 });
  const token = refreshed.accessToken;
  await call('get', '/users/me', '/users/me', { token, status: 200 });
  await call('patch', '/users/me', '/users/me', { token, body: { fullName: 'Sözleşme Deneme 2' }, status: 200 });
  assertEnvelope(await call('get', '/users/me/devices', '/users/me/devices?page=1&limit=5', { token, status: 200 }), { page: 1, limit: 5 });

  // messages
  const analysis = await call('post', '/messages/analyze', '/messages/analyze', {
    token, status: 200,
    body: { text: `Kargonuz bekliyor, ödemeyi yapın: ${MALICIOUS_URL}`, channel: 'sms', sender: SENDER },
  });
  const names = analysis.steps.map((step) => step.name);
  assert.deepEqual(names, STEP_ORDER, 'malicious link, sender and high risk run every step in order');
  assert.equal(analysis.riskLevel, 'high');
  assert.equal(analysis.links[0].source, 'safe_browsing');

  // A second analysis without link and sender skips link_check and reported_number.
  const plain = await call('post', '/messages/analyze', '/messages/analyze', { token, body: { text: 'Toplantı yarın 10da.', channel: 'whatsapp' }, status: 200 });
  for (const name of plain.steps.map((step) => step.name)) assert.ok(STEP_ORDER.includes(name), `unknown step ${name}`);
  assert.ok(!plain.steps.some((step) => step.name === 'link_check' || step.name === 'reported_number'));

  const list = await call('get', '/messages', '/messages?page=1&limit=1', { token, status: 200 });
  assertEnvelope(list, { page: 1, limit: 1 });
  assert.equal(list.total, 2);
  await call('get', '/messages/{id}', `/messages/${analysis.id}`, { token, status: 200 });
  await call('post', '/messages/{id}/feedback', `/messages/${analysis.id}/feedback`, { token, body: { isCorrect: false, suggestedLabel: 'normal' }, status: 201 });

  // complaints (real complaint-soap over HTTP)
  const created = await call('post', '/complaints', '/complaints', { token, body: { messageId: analysis.id }, status: 201 });
  assert.equal(created.status, 'received');
  assert.ok(!('rawSoapEnvelope' in created), 'POST /complaints does not return the SOAP envelope');
  const complaints = await call('get', '/complaints', '/complaints?page=1&limit=10', { token, status: 200 });
  assertEnvelope(complaints, { page: 1, limit: 10 });
  assert.ok(complaints.items.every((item) => !('rawSoapEnvelope' in item)), 'GET /complaints leaves the envelope out');
  const detail = await call('get', '/complaints/{id}', `/complaints/${created.id}`, { token, status: 200 });
  assert.match(detail.rawSoapEnvelope.request, /<CreateComplaint\b/);
  assert.match(detail.rawSoapEnvelope.response, /CreateComplaintResponse/);

  await call('post', '/auth/logout', '/auth/logout', { token, body: { refreshToken: refreshed.refreshToken }, status: 204 });
});

test('every operation of the three groups was exercised against the real handlers', { skip }, () => {
  const expected = listOperations(loadContract())
    .filter((op) => GROUPS.has(op.tag))
    .map((op) => `${op.method.toUpperCase()} ${op.path}`)
    .sort();
  assert.equal(expected.length, 14);
  assert.deepEqual([...exercised].sort(), expected);
});
