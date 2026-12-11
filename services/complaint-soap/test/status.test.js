// Durum geçişleri, zamanlayıcı turu ve numara üretimi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTransition, nextStatus } from '../src/status.js';
import { advanceDueComplaints, tickMs } from '../src/scheduler.js';
import { generateComplaintNo, COMPLAINT_NO_PATTERN } from '../src/complaint-no.js';
import { createMemoryRepository } from './helpers/memory-repository.js';

const at = (iso) => new Date(iso);
const record = (complaintNo, status, updatedAt) => ({
  complaintNo,
  clientReferenceNo: complaintNo.slice(-8).toLowerCase().padStart(24, '0'),
  status,
  receivedAt: at('2026-12-09T09:00:00Z'),
  updatedAt: at(updatedAt),
});

test('zamanlayıcı süresi dolan kayıtları bir adım ilerletir, son durumlara dokunmaz', async () => {
  const repository = createMemoryRepository();
  repository.docs.push(
    record('CMP-2026-AAAAAAA1', 'RECEIVED', '2026-12-09T09:00:00Z'), // süresi doldu
    record('CMP-2026-AAAAAAA2', 'RECEIVED', '2026-12-09T09:00:30Z'), // henüz değil
    record('CMP-2026-AAAAAAA3', 'IN_REVIEW', '2026-12-09T09:00:00Z'), // süresi doldu
    record('CMP-2026-AAAAAAA4', 'RESOLVED', '2026-12-09T08:00:00Z'),
    record('CMP-2026-AAAAAAA5', 'REJECTED', '2026-12-09T08:00:00Z'),
  );
  const now = at('2026-12-09T09:01:00Z');
  const result = await advanceDueComplaints({ repository, stepSeconds: 60, now });

  assert.deepEqual(result, { toInReview: 1, toResolved: 1 });
  const status = Object.fromEntries(repository.docs.map((d) => [d.complaintNo.slice(-1), d.status]));
  assert.deepEqual(status, { 1: 'IN_REVIEW', 2: 'RECEIVED', 3: 'RESOLVED', 4: 'RESOLVED', 5: 'REJECTED' });
  assert.equal(repository.docs[0].updatedAt.getTime(), now.getTime());
  assert.equal(repository.docs[3].updatedAt.toISOString(), '2026-12-09T08:00:00.000Z', 'son durum değişmez');
});

test('bir turda aynı kayıt iki adım atlamaz; sonraki adım için süre yeniden başlar', async () => {
  const repository = createMemoryRepository();
  repository.docs.push(record('CMP-2026-BBBBBBB1', 'RECEIVED', '2026-12-09T08:00:00Z'));
  await advanceDueComplaints({ repository, stepSeconds: 5, now: at('2026-12-09T09:00:00Z') });
  assert.equal(repository.docs[0].status, 'IN_REVIEW');
  await advanceDueComplaints({ repository, stepSeconds: 5, now: at('2026-12-09T09:00:04Z') });
  assert.equal(repository.docs[0].status, 'IN_REVIEW', '5 sn dolmadan ilerlemez');
  await advanceDueComplaints({ repository, stepSeconds: 5, now: at('2026-12-09T09:00:05Z') });
  assert.equal(repository.docs[0].status, 'RESOLVED');
});

test('kontrol aralığı adımın yarısıdır, 1-10 sn arasında tutulur', () => {
  assert.equal(tickMs(60), 10_000);
  assert.equal(tickMs(5), 2_500);
  assert.equal(tickMs(1), 1_000);
});

test('elle ilerletme kuralları: sonraki adım, REJECTED, geri gidiş ve son durum', () => {
  assert.equal(nextStatus('RECEIVED'), 'IN_REVIEW');
  assert.equal(nextStatus('RESOLVED'), null);
  assert.deepEqual(planTransition('RECEIVED'), { to: 'IN_REVIEW' });
  assert.deepEqual(planTransition('IN_REVIEW'), { to: 'RESOLVED' });
  assert.deepEqual(planTransition('RECEIVED', 'REJECTED'), { to: 'REJECTED' });
  assert.deepEqual(planTransition('IN_REVIEW', 'REJECTED'), { to: 'REJECTED' });
  assert.deepEqual(planTransition('RECEIVED', 'RESOLVED'), { to: 'RESOLVED' });
  assert.match(planTransition('IN_REVIEW', 'RECEIVED').error, /geri gidilemez/);
  assert.match(planTransition('IN_REVIEW', 'IN_REVIEW').error, /geri gidilemez/);
  assert.match(planTransition('RESOLVED', 'REJECTED').error, /son durumdur/);
  assert.match(planTransition('REJECTED').error, /son durumdur/);
  assert.match(planTransition('RECEIVED', 'DONE').error, /şunlardan biri/);
});

test('complaintNo CMP-<UTC yılı>-<8 büyük harf/rakam> biçimindedir', () => {
  const no = generateComplaintNo(at('2026-12-31T23:30:00-03:00')); // UTC'de 2027
  assert.match(no, COMPLAINT_NO_PATTERN);
  assert.equal(no.slice(0, 9), 'CMP-2027-');
  assert.equal(generateComplaintNo(at('2026-06-01T00:00:00Z'), () => 0), 'CMP-2026-AAAAAAAA');
  assert.equal(generateComplaintNo(at('2026-06-01T00:00:00Z'), () => 35), 'CMP-2026-99999999');
  const many = new Set(Array.from({ length: 2000 }, () => generateComplaintNo(at('2026-06-01T00:00:00Z'))));
  assert.equal(many.size, 2000);
});
