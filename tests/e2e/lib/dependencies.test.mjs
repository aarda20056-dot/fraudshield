// Birim testi: bağımlılık denetimlerinin uçtan uca kararı, sahte fetch ile
// (yığın gerekmez). Bağlantı hatası ve beklenmeyen durumlar fırlatmalı,
// kanıtlanmış mock ve E2E_ALLOW_MISSING ile seçilen eksiklik skip olmalı.
//   npm run test:e2e:unit
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { MOCK_SIGNATURES, WAITING } from './classify.mjs';
import {
  analyzeDependency, complaintsDependency, familyAlertsDependency, mailpitDependency, notificationsDependency,
} from './dependencies.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const user = { token: 'test-token' };
const none = { allowMissing: new Set() };
const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

/** Her çağrıda sıradaki yanıtı (ya da fırlatılacak hatayı) veren sahte fetch. */
function fakeFetch(...replies) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method });
    const reply = replies.shift();
    if (!reply) throw new Error(`beklenmeyen fetch: ${init?.method} ${url}`);
    if (reply instanceof Error) throw reply;
    return reply();
  };
  return calls;
}

const refused = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });

describe('analyzeDependency', () => {
  test('gerçek analiz → null (koş)', async () => {
    let n = 0;
    const body = () => ({ id: `${++n}`.padStart(24, '0'), createdAt: new Date().toISOString() });
    fakeFetch(() => json(200, body()), () => json(200, body()));
    assert.equal(await analyzeDependency(user, none), null);
  });
  test('sahte analiz → skip nedeni', async () => {
    fakeFetch(() => json(200, MOCK_SIGNATURES.analyzeMessage), () => json(200, MOCK_SIGNATURES.analyzeMessage));
    assert.equal(await analyzeDependency(user, none), WAITING.messages);
  });
  test('503 ML_UNAVAILABLE → fırlatır', async () => {
    fakeFetch(() => json(503, { code: 'ML_UNAVAILABLE' }));
    await assert.rejects(analyzeDependency(user, none), /HTTP 503 ML_UNAVAILABLE/);
  });
  test('500 → fırlatır; 401 → fırlatır', async () => {
    fakeFetch(() => json(500, { code: 'INTERNAL_ERROR' }));
    await assert.rejects(analyzeDependency(user, none), /HTTP 500/);
    fakeFetch(() => json(401, { code: 'UNAUTHORIZED' }));
    await assert.rejects(analyzeDependency(user, none), /kimlik doğrulama/);
  });
  test('bağlantı reddi → fırlatır', async () => {
    fakeFetch(refused());
    await assert.rejects(analyzeDependency(user, none), /ECONNREFUSED/);
  });
  test('bağlantı reddi + E2E_ALLOW_MISSING=messages → skip', async () => {
    fakeFetch(refused());
    assert.match(await analyzeDependency(user, { allowMissing: new Set(['messages']) }), /E2E_ALLOW_MISSING ile atlandı/);
  });
});

describe('complaintsDependency', () => {
  test('404 → null; sahte 201 → skip', async () => {
    fakeFetch(() => json(404, { code: 'NOT_FOUND' }));
    assert.equal(await complaintsDependency(user, none), null);
    fakeFetch(() => json(201, MOCK_SIGNATURES.createComplaint));
    assert.equal(await complaintsDependency(user, none), WAITING.complaints);
  });
  test('502 ve 500 → fırlatır', async () => {
    fakeFetch(() => json(502, { code: 'COMPLAINT_SERVICE_UNAVAILABLE' }));
    await assert.rejects(complaintsDependency(user, none), /HTTP 502/);
    fakeFetch(() => json(500, { code: 'INTERNAL_ERROR' }));
    await assert.rejects(complaintsDependency(user, none), /HTTP 500/);
  });
});

describe('notificationsDependency', () => {
  const probe = { email: false, inApp: true, shareMessageText: true };
  test('gerçek: boş liste, tercih gidiş-dönüşü, varsayılana geri alma → null', async () => {
    const calls = fakeFetch(
      () => json(200, { items: [], page: 1, limit: 20, total: 0 }),
      () => json(200, probe),
      () => json(200, probe),
      () => json(200, { email: true, inApp: true, shareMessageText: false }),
    );
    assert.equal(await notificationsDependency(user, none), null);
    assert.deepEqual(calls.map((call) => call.method), ['GET', 'PUT', 'GET', 'PUT']);
  });
  test('sahte liste → skip, tercihlere dokunmaz', async () => {
    const items = MOCK_SIGNATURES.listNotificationIds.map((id) => ({ id }));
    const calls = fakeFetch(() => json(200, { items, page: 1, limit: 20, total: 2 }));
    assert.equal(await notificationsDependency(user, none), WAITING.notifications);
    assert.equal(calls.length, 1);
  });
  test('403 ve 500 → fırlatır', async () => {
    fakeFetch(() => json(403, { code: 'FORBIDDEN' }));
    await assert.rejects(notificationsDependency(user, none), /roles seed/);
    fakeFetch(() => json(500, { code: 'INTERNAL_ERROR' }));
    await assert.rejects(notificationsDependency(user, none), /HTTP 500/);
  });
});

describe('familyAlertsDependency ve mailpitDependency', () => {
  test('family-alerts 500 → fırlatır; sahte → skip', async () => {
    fakeFetch(() => json(500, { code: 'INTERNAL_ERROR' }));
    await assert.rejects(familyAlertsDependency(user, none), /HTTP 500/);
    fakeFetch(() => json(200, { items: [{ messageId: MOCK_SIGNATURES.listFamilyAlertsMessageId }], total: 1 }));
    assert.equal(await familyAlertsDependency(user, none), WAITING['family-alerts']);
  });
  test('Mailpit yok → fırlatır; E2E_ALLOW_MISSING=mailpit ile skip', async () => {
    const version = async () => null;
    await assert.rejects(mailpitDependency({ ...none, version }), /E2E_ALLOW_MISSING=mailpit/);
    assert.match(await mailpitDependency({ allowMissing: new Set(['mailpit']), version }), /atlandı/);
    assert.equal(await mailpitDependency({ ...none, version: async () => 'v1.34.1' }), null);
  });
});
