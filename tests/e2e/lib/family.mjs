// Aile akışı: grup kur → e-postayla davet → Mailpit'ten token → kabul.
// family modülü ve notification servisi main'de gerçektir.
import assert from 'node:assert/strict';
import { api, expectStatus } from './http.mjs';
import { waitForInviteToken } from './mailpit.mjs';
import { createUser } from './users.mjs';

/** Kurucuyu (protected) ve `guardianCount` kadar guardian'ı olan bir grup kurar. */
export async function setupFamily({ guardianCount = 1, label = 'aile' } = {}) {
  const owner = await createUser(`${label}-kurucu`);
  const group = expectStatus(
    await api('POST', '/family-groups', { token: owner.token, body: { name: `E2E ${label}` } }),
    201,
    'grup kurma',
  );
  assert.equal(group.myRole, 'protected');

  const guardians = [];
  for (let index = 1; index <= guardianCount; index += 1) {
    const guardian = await createUser(`${label}-guardian${index}`);
    expectStatus(
      await api('POST', `/family-groups/${group.id}/invites`, { token: owner.token, body: { email: guardian.email } }),
      201,
      'davet',
    );
    const invite = await waitForInviteToken(guardian.email);
    const accepted = expectStatus(
      await api('POST', `/family-invites/${invite.token}/accept`, { token: guardian.token }),
      200,
      'davet kabulü',
    );
    guardians.push({ ...guardian, inviteToken: invite.token, inviteMailId: invite.messageId, membership: accepted });
  }
  return { owner, group, guardians };
}

/** Kara listedeki alan adını içeren, yüksek riskli olması beklenen mesaj metni. */
export function phishingText(domain, tag) {
  return `Acil! Hesabınız askıya alındı. Şifrenizi http://${domain}/dogrula adresinden hemen doğrulayın. Ref ${tag}`;
}
