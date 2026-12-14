// Senaryo 6 (servis durdurur; yalnızca E2E_DESTRUCTIVE=1 iken koşar):
//  a) complaint-soap durdurulunca ihbar 502 COMPLAINT_SERVICE_UNAVAILABLE ve
//     kayıt failed, analiz etkilenmiyor; servis açılınca aynı ihbar yinelenip
//     received oluyor (gateway yeniden başlatılmadan).
//  b) ml-service durdurulunca analiz 503 ML_UNAVAILABLE.
// Durdurulan servis her durumda (finally) yeniden başlatılır ve /health'te
// "up" görünene dek beklenir.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLACKLISTED_DOMAIN, SERVICE_RECOVERY_TIMEOUT_MS } from './lib/config.mjs';
import {
  analyzeDependency, complaintsDependency, destructiveDependency, dockerDependency, firstMissing,
} from './lib/dependencies.mjs';
import { containerId, startService, stopService } from './lib/docker.mjs';
import { phishingText } from './lib/family.mjs';
import { api, expectError, expectStatus, health } from './lib/http.mjs';
import { pollUntil } from './lib/poll.mjs';
import { createUser } from './lib/users.mjs';

function waitForHealth(key, state) {
  return pollUntil(async () => (await health()).body?.services?.[key] === state, {
    timeoutMs: SERVICE_RECOVERY_TIMEOUT_MS,
    intervalMs: 1_000,
    what: `/health services.${key} = ${state}`,
  });
}

async function analyze(user, tag) {
  return api('POST', '/messages/analyze', {
    token: user.token,
    body: { text: phishingText(BLACKLISTED_DOMAIN, tag), channel: 'sms', sender: '+905550006677' },
  });
}

test('senaryo 6a: complaint-soap kapalı → 502 ve failed, açılınca yineleme received', async (t) => {
  const user = await createUser('s6-soap');
  const missing = await firstMissing(
    destructiveDependency,
    () => dockerDependency(() => containerId('complaint-soap')),
    () => analyzeDependency(user),
    () => complaintsDependency(user),
  );
  if (missing) return t.skip(missing);

  const message = expectStatus(await analyze(user, 's6a'), 200, 'analiz');
  let complaintId;
  await stopService('complaint-soap');
  try {
    await waitForHealth('complaintSoap', 'down');
    const failed = expectError(
      await api('POST', '/complaints', { token: user.token, body: { messageId: message.id } }),
      502, 'COMPLAINT_SERVICE_UNAVAILABLE', 'complaint-soap kapalıyken ihbar',
    );
    complaintId = failed.details?.complaintId;
    assert.ok(complaintId, 'details.complaintId dönmeli');
    const record = expectStatus(await api('GET', `/complaints/${complaintId}`, { token: user.token }), 200, 'failed kayıt');
    assert.equal(record.status, 'failed');
    assert.equal(record.complaintNo, null);
    expectStatus(await analyze(user, 's6a-analiz-etkilenmez'), 200, 'complaint-soap kapalıyken analiz');
  } finally {
    await startService('complaint-soap');
    await waitForHealth('complaintSoap', 'up');
  }

  const retried = expectStatus(
    await api('POST', '/complaints', { token: user.token, body: { messageId: message.id } }),
    200,
    'servis açılınca aynı ihbarın yinelenmesi',
  );
  assert.equal(retried.id, complaintId);
  assert.equal(retried.status, 'received');
  assert.match(retried.complaintNo, /^CMP-\d{4}-[A-Z0-9]{8}$/);
});

test('senaryo 6b: ml-service kapalı → 503 ML_UNAVAILABLE', async (t) => {
  const user = await createUser('s6-ml');
  const missing = await firstMissing(
    destructiveDependency,
    () => dockerDependency(() => containerId('ml-service')),
    () => analyzeDependency(user),
  );
  if (missing) return t.skip(missing);

  await stopService('ml-service');
  try {
    await waitForHealth('mlService', 'down');
    expectError(await analyze(user, 's6b'), 503, 'ML_UNAVAILABLE', 'ml-service kapalıyken analiz');
  } finally {
    await startService('ml-service');
    await waitForHealth('mlService', 'up');
  }
  expectStatus(await analyze(user, 's6b-sonra'), 200, 'ml-service açılınca analiz');
});
