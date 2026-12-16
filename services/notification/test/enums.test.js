// Servis packages/db-models paketine bağlanmaz, değerleri kendi yazar. Bu test yazılan değerlerin
// ortak kaynakla (packages/db-models/enums.js, bağımlılığı olmayan CommonJS dosyası) aynı kaldığını denetler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import enums from '../../../packages/db-models/enums.js';
import { EVENT_PAYLOADS, EVENT_TYPES } from '../src/events.js';
import { TEMPLATES } from './helpers/memory-repository.js';

const accepted = (rule, values) => values.filter((value) => rule.test(value));

test('olay adları db-models enums.js ile aynı', () => {
  assert.deepEqual([...EVENT_TYPES].sort(), [...enums.EVENT_TYPES].sort());
});

test('payload değerleri: etiket ve risk düzeyi enums.js ile aynı, ihbar durumunda yalnız bildirilenler', () => {
  const { riskLevel, label } = EVENT_PAYLOADS.HIGH_RISK_DETECTED;
  assert.deepEqual(accepted(riskLevel, enums.RISK_LEVELS), [...enums.RISK_LEVELS]);
  assert.deepEqual(accepted(label, enums.LABELS), [...enums.LABELS]);
  // pending, received ve failed için bildirim gönderilmez (docs/notification-contract.md §2).
  assert.deepEqual(
    accepted(EVENT_PAYLOADS.COMPLAINT_STATUS_CHANGED.status, enums.COMPLAINT_STATUSES),
    ['in_review', 'resolved', 'rejected'],
  );
});

test('her olay ve kanal için bir şablon var', () => {
  const pairs = enums.EVENT_TYPES.flatMap((event) => enums.NOTIFICATION_CHANNELS.map((channel) => `${event}/${channel}`));
  assert.deepEqual(TEMPLATES.map(({ eventType, channel }) => `${eventType}/${channel}`).sort(), pairs.sort());
});
