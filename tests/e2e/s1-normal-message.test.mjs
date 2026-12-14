// Senaryo 1: normal mesaj → riskLevel low, familyNotified false, notify adımı
// yok ve guardian'a bildirim (in_app ya da e-posta) gitmiyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeDependency, firstMissing, mailpitDependency, notificationsDependency,
} from './lib/dependencies.mjs';
import { setupFamily } from './lib/family.mjs';
import { api, expectStatus } from './lib/http.mjs';
import { messageIdsTo } from './lib/mailpit.mjs';
import { createUser } from './lib/users.mjs';

test('senaryo 1: normal mesaj düşük risk, aileye bildirim yok', async (t) => {
  const missing = await firstMissing(mailpitDependency);
  if (missing) return t.skip(missing);

  const { owner, guardians: [guardian] } = await setupFamily({ label: 's1' });
  const analyzeMissing = await analyzeDependency(owner);
  if (analyzeMissing) return t.skip(analyzeMissing);

  const mailsBefore = await messageIdsTo(guardian.email);
  const result = expectStatus(
    await api('POST', '/messages/analyze', {
      token: owner.token,
      body: { text: 'Merhaba, cumartesi kahvaltıya bekliyoruz. Sevgiler.', channel: 'whatsapp', sender: '+905550001122' },
    }),
    200,
    'normal mesaj analizi',
  );
  assert.equal(result.riskLevel, 'low');
  assert.equal(result.familyNotified, false);
  // notify adımı yoksa gateway bildirim servisini çağırmamıştır: e-posta da kuyruğa girmez.
  assert.ok(!result.steps.some((step) => step.name === 'notify'), 'normal mesajda notify adımı çalışmamalı');
  const mailsAfter = await messageIdsTo(guardian.email);
  assert.deepEqual([...mailsAfter].filter((id) => !mailsBefore.has(id)), [], 'guardian\'a yeni e-posta gitmemeli');

  const notificationsMissing = await notificationsDependency(await createUser('s1-yoklama'));
  if (notificationsMissing) {
    t.diagnostic(`in_app denetimi atlandı: ${notificationsMissing}`);
    return;
  }
  const list = expectStatus(await api('GET', '/notifications', { token: guardian.token }), 200, 'guardian bildirimleri');
  assert.ok(
    !list.items.some((item) => item.eventType === 'HIGH_RISK_DETECTED' && item.payload?.messageId === result.id),
    'normal mesaj için HIGH_RISK_DETECTED kaydı açılmamalı',
  );
});
