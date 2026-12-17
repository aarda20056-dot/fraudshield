// Senaryo 5: e-posta kanalı kapalı guardian'a e-posta gitmiyor ama in_app gidiyor.
// Pozitif kontrol: aynı gruptaki e-postası açık ikinci guardian'ın e-postası
// gelene dek beklenir; o geldiyse servis bu olayın e-postalarını göndermiştir.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLACKLISTED_DOMAIN, NOTIFY_TIMEOUT_MS } from './lib/config.mjs';
import {
  analyzeDependency, firstMissing, mailpitDependency, notificationsDependency,
} from './lib/dependencies.mjs';
import { phishingText, setupFamily } from './lib/family.mjs';
import { api, expectStatus } from './lib/http.mjs';
import { messageIdsTo, waitForNewMessage } from './lib/mailpit.mjs';
import { pollUntil } from './lib/poll.mjs';
import { createUser } from './lib/users.mjs';

test('senaryo 5: e-posta kanalı kapalı guardian yalnız in_app alır', async (t) => {
  const missing = await firstMissing(
    mailpitDependency,
    async () => notificationsDependency(await createUser('s5-yoklama')),
  );
  if (missing) return t.skip(missing);

  const { owner, guardians: [quiet, control] } = await setupFamily({ guardianCount: 2, label: 's5' });
  const analyzeMissing = await analyzeDependency(owner);
  if (analyzeMissing) return t.skip(analyzeMissing);

  expectStatus(
    await api('PUT', '/users/me/notification-preferences', {
      token: quiet.token,
      body: { email: false, inApp: true, shareMessageText: false },
    }),
    200,
    'guardian e-postayı kapatır',
  );
  const quietBefore = await messageIdsTo(quiet.email);
  const controlBefore = await messageIdsTo(control.email);

  const result = expectStatus(
    await api('POST', '/messages/analyze', {
      token: owner.token,
      body: { text: phishingText(BLACKLISTED_DOMAIN, 's5'), channel: 'email', sender: 'destek@hesap-dogrula.example' },
    }),
    200,
    'yüksek riskli mesaj analizi',
  );
  assert.equal(result.riskLevel, 'high');
  assert.equal(result.familyNotified, true);

  const inApp = await pollUntil(async () => {
    const list = expectStatus(await api('GET', '/notifications', { token: quiet.token }), 200, 'bildirimler');
    return list.items.find((entry) => entry.eventType === 'HIGH_RISK_DETECTED' && entry.payload?.messageId === result.id);
  }, { timeoutMs: NOTIFY_TIMEOUT_MS, what: 'e-postası kapalı guardian in_app' });
  assert.ok(inApp);

  await waitForNewMessage(control.email, controlBefore);
  const quietAfter = await messageIdsTo(quiet.email);
  assert.deepEqual([...quietAfter].filter((id) => !quietBefore.has(id)), [], 'e-postası kapalı guardian\'a e-posta gitmemeli');
});
