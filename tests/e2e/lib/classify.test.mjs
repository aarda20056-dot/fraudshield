// Birim testi: bağımlılık sınıflandırması (yığın gerekmez).
//   npm run test:e2e:unit
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  MOCK_SIGNATURES, WAITING, classifyAnalyze, classifyComplaints, classifyFamilyAlerts,
  classifyNotifications, decide, error, mock, parseAllowMissing, ready,
} from './classify.mjs';

const res = (status, body) => ({ status, body });
const now = () => new Date().toISOString();
const mockAnalysis = { ...MOCK_SIGNATURES.analyzeMessage, label: 'fraud', riskLevel: 'high' };
const realAnalysis = (id) => ({ id, label: 'normal', riskLevel: 'low', createdAt: now() });

describe('classifyAnalyze', () => {
  test('gerçek: iki ayrı id → ready', () => {
    assert.deepEqual(classifyAnalyze(res(200, realAnalysis('a'.repeat(24))), res(200, realAnalysis('b'.repeat(24)))), ready());
  });
  test('sahte imza (sabit id ve createdAt) → mock', () => {
    assert.deepEqual(classifyAnalyze(res(200, mockAnalysis), res(200, mockAnalysis)), mock('messages'));
  });
  for (const status of [500, 502, 503, 401, 403, 404]) {
    test(`HTTP ${status} → error (skip değil)`, () => {
      assert.equal(classifyAnalyze(res(status, { code: 'X' })).status, 'error');
    });
  }
  test('401 iletisi kimlik doğrulamayı, 403 iletisi roles seed\'ini söyler', () => {
    assert.match(classifyAnalyze(res(401, { code: 'UNAUTHORIZED' })).reason, /kimlik doğrulama/);
    assert.match(classifyAnalyze(res(403, { code: 'FORBIDDEN' })).reason, /roles seed/);
  });
  test('ikinci çağrı 503 → error', () => {
    assert.equal(classifyAnalyze(res(200, realAnalysis('a'.repeat(24))), res(503, { code: 'ML_UNAVAILABLE' })).status, 'error');
  });
  test('gerçek gibi ama iki analiz aynı id → error (mock sayılmaz)', () => {
    const body = realAnalysis('c'.repeat(24));
    assert.equal(classifyAnalyze(res(200, body), res(200, body)).status, 'error');
  });
  test('200 ama gövdede id yok → error', () => {
    assert.equal(classifyAnalyze(res(200, {}), res(200, {})).status, 'error');
  });
});

describe('classifyComplaints', () => {
  test('404 NOT_FOUND → ready', () => {
    assert.deepEqual(classifyComplaints(res(404, { code: 'NOT_FOUND' })), ready());
  });
  test('201 sahte imza → mock', () => {
    assert.deepEqual(classifyComplaints(res(201, { ...MOCK_SIGNATURES.createComplaint, status: 'received' })), mock('complaints'));
  });
  for (const [status, body] of [[500, { code: 'INTERNAL_ERROR' }], [502, { code: 'COMPLAINT_SERVICE_UNAVAILABLE' }],
    [201, { id: 'd'.repeat(24), complaintNo: 'CMP-2026-AAAAAAAA' }], [404, { code: 'OTHER' }], [401, null]]) {
    test(`HTTP ${status} ${body?.code ?? ''} → error`, () => {
      assert.equal(classifyComplaints(res(status, body)).status, 'error');
    });
  }
});

describe('classifyNotifications', () => {
  const probe = { email: false, inApp: true, shareMessageText: true };
  const empty = res(200, { items: [], page: 1, limit: 20, total: 0 });
  test('boş liste ve tercih saklanıyor → ready', () => {
    assert.deepEqual(classifyNotifications({ list: empty, put: res(200, probe), get: res(200, probe), probe }), ready());
  });
  test('sahte liste imzası → mock', () => {
    const items = MOCK_SIGNATURES.listNotificationIds.map((id) => ({ id }));
    assert.deepEqual(classifyNotifications({ list: res(200, { items, total: 2 }) }), mock('notifications'));
  });
  test('GET 500 / 403 → error', () => {
    assert.equal(classifyNotifications({ list: res(500, { code: 'INTERNAL_ERROR' }) }).status, 'error');
    assert.equal(classifyNotifications({ list: res(403, { code: 'FORBIDDEN' }) }).status, 'error');
  });
  test('yeni kullanıcıya imzasız dolu liste → error', () => {
    assert.equal(classifyNotifications({ list: res(200, { items: [{ id: 'e'.repeat(24) }], total: 1 }) }).status, 'error');
  });
  test('PUT 400 / GET 502 → error', () => {
    assert.equal(classifyNotifications({ list: empty, put: res(400, { code: 'VALIDATION_ERROR' }), get: res(200, probe), probe }).status, 'error');
    assert.equal(classifyNotifications({ list: empty, put: res(200, probe), get: res(502, null), probe }).status, 'error');
  });
  test('tercih saklanmıyor → error (mock sayılmaz)', () => {
    const other = { email: true, inApp: true, shareMessageText: false };
    assert.equal(classifyNotifications({ list: empty, put: res(200, probe), get: res(200, other), probe }).status, 'error');
  });
});

describe('classifyFamilyAlerts', () => {
  test('guardian olmayana boş liste → ready', () => {
    assert.deepEqual(classifyFamilyAlerts(res(200, { items: [], total: 0 })), ready());
  });
  test('sahte imza → mock', () => {
    const items = [{ messageId: MOCK_SIGNATURES.listFamilyAlertsMessageId }];
    assert.deepEqual(classifyFamilyAlerts(res(200, { items, total: 1 })), mock('family-alerts'));
  });
  test('500 ve imzasız dolu liste → error', () => {
    assert.equal(classifyFamilyAlerts(res(500, { code: 'INTERNAL_ERROR' })).status, 'error');
    assert.equal(classifyFamilyAlerts(res(200, { items: [{ messageId: 'f'.repeat(24) }], total: 1 })).status, 'error');
  });
});

describe('decide ve E2E_ALLOW_MISSING', () => {
  const none = new Set();
  test('ready → null, mock → bekleme nedeni', () => {
    assert.equal(decide('messages', ready(), none), null);
    assert.equal(decide('messages', mock('messages'), none), WAITING.messages);
  });
  test('error ve izin yok → fırlatır (test başarısız)', () => {
    assert.throws(() => decide('complaints', error('HTTP 500'), none), /complaints bağımlılığı hazır değil: HTTP 500.*E2E_ALLOW_MISSING=complaints/);
  });
  test('error ama E2E_ALLOW_MISSING ile seçilmiş → skip nedeni', () => {
    assert.match(decide('mailpit', error('ulaşılamıyor'), new Set(['mailpit'])), /E2E_ALLOW_MISSING ile atlandı/);
  });
  test('izin başka bağımlılık için verilmişse yine fırlatır', () => {
    assert.throws(() => decide('messages', error('HTTP 503'), new Set(['mailpit'])));
  });
  test('parseAllowMissing: virgüllü liste, boşluklar, boş değer', () => {
    assert.deepEqual([...parseAllowMissing(' messages, mailpit ,')], ['messages', 'mailpit']);
    assert.equal(parseAllowMissing(undefined).size, 0);
  });
  test('parseAllowMissing: bilinmeyen ad hata verir', () => {
    assert.throws(() => parseAllowMissing('mesages'), /bilinmeyen ad: mesages/);
  });
});
