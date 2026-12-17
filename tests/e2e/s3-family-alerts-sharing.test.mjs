// Senaryo 3: shareMessageText kapalıyken GET /family-alerts metinsiz, korunan
// kişi tercihini açınca metinli; grup dışı kullanıcı uyarıyı göremiyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLACKLISTED_DOMAIN } from './lib/config.mjs';
import {
  analyzeDependency, familyAlertsDependency, firstMissing, mailpitDependency, notificationsDependency,
} from './lib/dependencies.mjs';
import { phishingText, setupFamily } from './lib/family.mjs';
import { api, expectStatus } from './lib/http.mjs';
import { createUser } from './lib/users.mjs';

async function alertFor(user, messageId) {
  const page = expectStatus(await api('GET', '/family-alerts', { token: user.token }), 200, 'family-alerts');
  return { page, alert: page.items.find((item) => item.messageId === messageId) };
}

test('senaryo 3: family-alerts metin paylaşımı ve grup dışı erişim', async (t) => {
  const outsider = await createUser('s3-grup-disi');
  const missing = await firstMissing(
    mailpitDependency,
    () => familyAlertsDependency(outsider),
    () => notificationsDependency(outsider), // PUT /users/me/notification-preferences gerçek olmalı
  );
  if (missing) return t.skip(missing);

  const { owner, guardians: [guardian] } = await setupFamily({ label: 's3' });
  const analyzeMissing = await analyzeDependency(owner);
  if (analyzeMissing) return t.skip(analyzeMissing);

  const text = phishingText(BLACKLISTED_DOMAIN, `s3-${Date.now()}`);
  const result = expectStatus(
    await api('POST', '/messages/analyze', { token: owner.token, body: { text, channel: 'sms', sender: '+905550003344' } }),
    200,
    'yüksek riskli mesaj analizi',
  );
  assert.equal(result.riskLevel, 'high');

  // Varsayılan: shareMessageText kapalı → yalnız risk özeti.
  const closed = await alertFor(guardian, result.id);
  assert.ok(closed.alert, 'guardian uyarıyı görmeli');
  assert.equal(closed.alert.messageText, null);
  assert.deepEqual(closed.alert.protectedUser, { userId: owner.id, fullName: owner.fullName });
  assert.equal(closed.alert.riskLevel, 'high');
  for (const key of ['page', 'limit', 'total', 'items']) assert.ok(key in closed.page, `zarfta ${key} olmalı`);

  expectStatus(
    await api('PUT', '/users/me/notification-preferences', {
      token: owner.token,
      body: { email: true, inApp: true, shareMessageText: true },
    }),
    200,
    'korunan kişi metin paylaşımını açar',
  );
  const open = await alertFor(guardian, result.id);
  assert.equal(open.alert?.messageText, text);

  const outsiderView = await alertFor(outsider, result.id);
  assert.equal(outsiderView.alert, undefined, 'grup dışı kullanıcı uyarıyı görmemeli');
  assert.equal(outsiderView.page.total, 0);
  assert.equal((await alertFor(owner, result.id)).alert, undefined, 'korunan kişi kendi uyarısını guardian listesinde görmez');
});
