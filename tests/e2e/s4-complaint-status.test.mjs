// Senaryo 4: POST /complaints → complaintNo; aynı messageId ikinci kez 409;
// elle ilerletme betiğinden sonra status ilerliyor (eşitleme en çok 90 sn
// yoklanır) ve COMPLAINT_STATUS_CHANGED bildirimi ihbar sahibine düşüyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLACKLISTED_DOMAIN, COMPLAINT_SYNC_TIMEOUT_MS, NOTIFY_TIMEOUT_MS } from './lib/config.mjs';
import {
  analyzeDependency, complaintsDependency, dockerDependency, firstMissing, notificationsDependency,
} from './lib/dependencies.mjs';
import { advanceComplaintStatus, containerId } from './lib/docker.mjs';
import { phishingText } from './lib/family.mjs';
import { api, expectError, expectStatus } from './lib/http.mjs';
import { pollUntil } from './lib/poll.mjs';
import { createUser } from './lib/users.mjs';

const COMPLAINT_NO = /^CMP-\d{4}-[A-Z0-9]{8}$/;

test('senaryo 4: ihbar, tekrar 409, durum eşitleme ve bildirim', async (t) => {
  const owner = await createUser('s4-ihbar');
  const missing = await firstMissing(
    () => analyzeDependency(owner),
    () => complaintsDependency(owner),
  );
  if (missing) return t.skip(missing);

  const message = expectStatus(
    await api('POST', '/messages/analyze', {
      token: owner.token,
      body: { text: phishingText(BLACKLISTED_DOMAIN, 's4'), channel: 'sms', sender: '+905550004455' },
    }),
    200,
    'analiz',
  );

  const complaint = expectStatus(
    await api('POST', '/complaints', { token: owner.token, body: { messageId: message.id } }),
    201,
    'ihbar',
  );
  assert.match(complaint.complaintNo, COMPLAINT_NO);
  assert.equal(complaint.status, 'received');
  assert.equal(complaint.messageId, message.id);

  const duplicate = expectError(
    await api('POST', '/complaints', { token: owner.token, body: { messageId: message.id } }),
    409, 'COMPLAINT_ALREADY_EXISTS', 'aynı messageId ikinci kez',
  );
  assert.equal(duplicate.details?.complaintId, complaint.id);

  const detail = expectStatus(await api('GET', `/complaints/${complaint.id}`, { token: owner.token }), 200, 'ihbar ayrıntısı');
  assert.ok(detail.rawSoapEnvelope?.request?.includes('CreateComplaint'), 'rawSoapEnvelope.request dolu olmalı');
  assert.ok(detail.rawSoapEnvelope?.response?.includes(complaint.complaintNo), 'rawSoapEnvelope.response complaintNo taşımalı');

  const dockerMissing = await dockerDependency(() => containerId('complaint-soap'));
  await t.test('elle ilerletme → status ilerler, COMPLAINT_STATUS_CHANGED', { skip: dockerMissing ?? false }, async (st) => {
    await advanceComplaintStatus(complaint.complaintNo);
    const advanced = await pollUntil(async () => {
      const current = expectStatus(await api('GET', `/complaints/${complaint.id}`, { token: owner.token }), 200, 'ihbar');
      return current.status !== 'received' ? current : null;
    }, { timeoutMs: COMPLAINT_SYNC_TIMEOUT_MS, intervalMs: 2_000, what: 'durum eşitleme (received → in_review)' });
    assert.equal(advanced.status, 'in_review');
    assert.ok(advanced.statusHistory.some((entry) => entry.status === 'in_review'), 'statusHistory\'ye satır eklenmeli');

    const notificationsMissing = await notificationsDependency(await createUser('s4-yoklama'));
    if (notificationsMissing) return st.skip(notificationsMissing);
    const item = await pollUntil(async () => {
      const list = expectStatus(await api('GET', '/notifications', { token: owner.token }), 200, 'bildirimler');
      return list.items.find((entry) => entry.eventType === 'COMPLAINT_STATUS_CHANGED'
        && entry.payload?.complaintId === complaint.id);
    }, { timeoutMs: NOTIFY_TIMEOUT_MS, what: 'COMPLAINT_STATUS_CHANGED in_app' });
    assert.deepEqual(item.payload, { complaintId: complaint.id, complaintNo: complaint.complaintNo, status: 'in_review' });
  });
});
