// Rules of the approval check. Run: node --test ".github/scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardIdsFromTitle, decide, numbersFromTitle, personsFromLabels } from './approvals.mjs';

const team = { 1: 'ana', 2: 'bora', 3: 'cem', 4: 'defne', 5: 'ece' };
const review = (login, state, submitted_at = '2026-01-01T10:00:00Z') => ({ user: { login }, state, submitted_at });

test('card ids come from the leading bracket only', () => {
  assert.deepEqual(cardIdsFromTitle('[K3-05] SOAP Fault eşlemesi'), ['K3-05']);
  assert.deepEqual(cardIdsFromTitle('[ORT-02] Sözlük'), ['ORT-02']);
  assert.deepEqual(cardIdsFromTitle('[K5-03..K5-07] Aşama 1–2'), ['K5-03', 'K5-04', 'K5-05', 'K5-06', 'K5-07']);
  assert.deepEqual(cardIdsFromTitle('[K1-01, K1-02] iki kart'), ['K1-01', 'K1-02']);
  assert.deepEqual(cardIdsFromTitle('Düzeltme: [K3-05] ortada'), []);
  assert.deepEqual(cardIdsFromTitle('Başlıksız'), []);
});

test('issue numbers and approver labels are read', () => {
  assert.deepEqual(numbersFromTitle('[K3-05] desenler (#96)'), [96]);
  assert.deepEqual(personsFromLabels(['stage-1', 'person-3', 'approver-4', 'approver-2']), [2, 4]);
});

test('every labelled approver has to approve', () => {
  const partial = decide({ author: 'cem', team, required: [2, 4], reviews: [review('bora', 'APPROVED')] });
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.missing.map((m) => m.person), [4]);
  const full = decide({
    author: 'cem',
    team,
    required: [2, 4],
    reviews: [review('bora', 'APPROVED'), review('Defne', 'APPROVED')],
  });
  assert.equal(full.ok, true);
});

test('without labels any one team member is enough, but not nobody', () => {
  assert.equal(decide({ author: 'cem', team, required: [], reviews: [] }).ok, false);
  assert.equal(decide({ author: 'cem', team, required: [], reviews: [review('ece', 'APPROVED')] }).ok, true);
});

test('the author is never required and cannot approve their own work', () => {
  const result = decide({ author: 'bora', team, required: [2, 3], reviews: [review('bora', 'APPROVED')] });
  assert.deepEqual(result.missing.map((m) => m.person), [3]);
  assert.equal(decide({ author: 'bora', team, required: [2], reviews: [review('bora', 'APPROVED')] }).ok, false);
});

test('only team members count; comments do not change a verdict', () => {
  const outsider = decide({ author: 'cem', team, required: [], reviews: [review('github-actions[bot]', 'APPROVED')] });
  assert.equal(outsider.ok, false);
  const commented = decide({
    author: 'cem',
    team,
    required: [2],
    reviews: [review('bora', 'APPROVED'), review('bora', 'COMMENTED')],
  });
  assert.equal(commented.ok, true);
});

test('the latest review wins: dismissal and requested changes block', () => {
  const dismissed = decide({
    author: 'cem',
    team,
    required: [2],
    reviews: [review('bora', 'APPROVED'), review('bora', 'DISMISSED')],
  });
  assert.equal(dismissed.ok, false);
  const changes = decide({
    author: 'cem',
    team,
    required: [2],
    reviews: [review('bora', 'APPROVED'), review('ece', 'CHANGES_REQUESTED')],
  });
  assert.equal(changes.ok, false);
  assert.match(changes.description, /Değişiklik istendi/);
});

test('approvals given after the merge do not count for the push check', () => {
  const late = decide({
    author: 'cem',
    team,
    required: [2],
    reviews: [review('bora', 'APPROVED', '2026-01-02T00:00:00Z')],
    cutoff: '2026-01-01T12:00:00Z',
  });
  assert.equal(late.ok, false);
});
