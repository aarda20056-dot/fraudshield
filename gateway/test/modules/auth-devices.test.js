import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createMemoryStore } from '../../src/data/memoryStore.js';
import { bearer, buildApp, USER_ID, ADMIN_ID } from '../helpers.js';

test('the auth module lists a page of devices belonging to the caller', async () => {
  const store = createMemoryStore();
  const older = new Date('2026-12-01T00:00:00Z');
  const newer = new Date('2026-12-02T00:00:00Z');
  const { id } = await store.devices.upsert({ userId: USER_ID, deviceKey: 'older', at: older });
  await store.devices.upsert({ userId: USER_ID, deviceKey: 'newer', at: newer });
  await store.devices.upsert({ userId: ADMIN_ID, deviceKey: 'other', at: newer });

  const response = await request(buildApp({ store }))
    .get('/api/v1/users/me/devices?page=2&limit=1')
    .set(bearer('user'))
    .expect(200);

  assert.deepEqual(response.body, {
    items: [{ id, userAgent: null, lastSeenAt: older.toISOString(), createdAt: older.toISOString() }],
    page: 2,
    limit: 1,
    total: 2,
  });
});
