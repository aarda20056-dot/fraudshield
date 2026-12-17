// Senaryo 2: grup kur → davet → kabul → kara listedeki alan adını içeren mesaj
// → riskLevel high, familyNotified true, steps içinde notify, guardian'da
// in_app kayıt ve Mailpit'te e-posta.
// Aile akışı (family modülü + notification servisi + Mailpit) bugün gerçek
// servislere karşı koşar; analiz kısmı K2-08'e, in_app kısmı #154'e bağlıdır.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLACKLISTED_DOMAIN, NOTIFY_TIMEOUT_MS } from './lib/config.mjs';
import {
  analyzeDependency, firstMissing, mailpitDependency, notificationsDependency,
} from './lib/dependencies.mjs';
import { phishingText, setupFamily } from './lib/family.mjs';
import { api, expectError, expectStatus } from './lib/http.mjs';
import { waitForNewMessage } from './lib/mailpit.mjs';
import { pollUntil } from './lib/poll.mjs';
import { createUser } from './lib/users.mjs';

test('senaryo 2: aile daveti ve yüksek riskli mesajda guardian uyarısı', async (t) => {
  const missing = await firstMissing(mailpitDependency);
  if (missing) return t.skip(missing);

  let family;
  await t.test('grup kur → davet → Mailpit\'ten token → kabul → guardian', async () => {
    family = await setupFamily({ label: 's2' });
    const { owner, group, guardians: [guardian] } = family;

    const ownerView = expectStatus(await api('GET', '/family-groups/mine', { token: owner.token }), 200, 'kurucu grupları');
    const mine = ownerView.items.find((item) => item.id === group.id);
    assert.ok(mine, 'kurucu grubunu görmeli');
    const roles = Object.fromEntries(mine.members.map((member) => [member.userId, member.role]));
    assert.deepEqual(roles, { [owner.id]: 'protected', [guardian.id]: 'guardian' });
    assert.deepEqual(mine.pendingInvites, [], 'kabul edilen davet bekleyenlerde kalmamalı');

    const guardianView = expectStatus(await api('GET', '/family-groups/mine', { token: guardian.token }), 200, 'guardian grupları');
    assert.equal(guardianView.items.find((item) => item.id === group.id)?.myRole, 'guardian');
    assert.ok(!JSON.stringify(guardianView).includes(guardian.inviteToken), 'token yanıtta yer almamalı');

    expectError(
      await api('POST', `/family-invites/${guardian.inviteToken}/accept`, { token: guardian.token }),
      409, 'FAMILY_INVITE_ALREADY_ACCEPTED', 'aynı token ikinci kez',
    );
    const stranger = await createUser('s2-yabanci');
    expectError(
      await api('POST', `/family-groups/${group.id}/invites`, { token: stranger.token, body: { email: stranger.email } }),
      404, 'NOT_FOUND', 'üye olmayanın daveti',
    );
  });
  if (!family) return;

  const { owner, guardians: [guardian] } = family;
  const analyzeMissing = await analyzeDependency(owner);

  let result;
  await t.test('kara listedeki alan adı → high, familyNotified, notify adımı', { skip: analyzeMissing ?? false }, async () => {
    result = expectStatus(
      await api('POST', '/messages/analyze', {
        token: owner.token,
        body: { text: phishingText(BLACKLISTED_DOMAIN, 's2'), channel: 'sms', sender: '+905550002233' },
      }),
      200,
      'yüksek riskli mesaj analizi',
    );
    assert.equal(result.riskLevel, 'high');
    assert.equal(result.familyNotified, true);
    assert.ok(result.steps.some((step) => step.name === 'notify'), 'steps içinde notify adımı olmalı');
    const link = result.links.find((item) => item.url.includes(BLACKLISTED_DOMAIN));
    assert.equal(link?.verdict, 'malicious');
  });

  await t.test('guardian\'a e-posta (Mailpit)', { skip: analyzeMissing ?? false }, async () => {
    assert.ok(result, 'analiz adımı geçmeli');
    const known = new Set([guardian.inviteMailId]);
    const mail = await waitForNewMessage(guardian.email, known);
    assert.ok(!mail.Snippet?.includes(BLACKLISTED_DOMAIN), 'e-posta şüpheli linki taşımamalı');
  });

  const notificationsMissing = analyzeMissing ?? await notificationsDependency(await createUser('s2-yoklama'));
  await t.test('guardian\'da in_app HIGH_RISK_DETECTED kaydı', { skip: notificationsMissing ?? false }, async () => {
    assert.ok(result, 'analiz adımı geçmeli');
    const item = await pollUntil(async () => {
      const list = expectStatus(await api('GET', '/notifications', { token: guardian.token }), 200, 'guardian bildirimleri');
      return list.items.find((entry) => entry.eventType === 'HIGH_RISK_DETECTED' && entry.payload?.messageId === result.id);
    }, { timeoutMs: NOTIFY_TIMEOUT_MS, what: 'guardian in_app HIGH_RISK_DETECTED' });
    assert.equal(item.readAt, null);
    assert.equal(item.payload.riskLevel, 'high');
    assert.ok(!JSON.stringify(item).includes(BLACKLISTED_DOMAIN), 'bildirim mesaj metni ya da link taşımamalı');
  });
});
