// Read marks of the notification service client (K3-09): the request the
// gateway sends to the internal endpoints and how their answers are mapped.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createNotificationClient,
  NotificationNotFoundError,
  NotificationServiceError,
} from '../src/clients/notificationServiceClient.js';

const BASE = 'http://notification:3002';
const USER = '6650a0000000000000000001';
const NOTIFICATION = '6650a0000000000000000141';
const REQUEST_ID = '9c0d1e2f-3a4b-4c5d-8e6f-8a9b0c1d2e3f';

/** A fetch stand-in that records the call and answers `status` with `body`. */
function fakeFetch(status, body) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  };
  return { calls, impl };
}

test('markRead sends PATCH /internal/notifications/:id/read with {userId} and X-Request-Id', async () => {
  const fetch = fakeFetch(200, { id: NOTIFICATION, readAt: '2026-12-09T09:40:00.000Z' });
  const client = createNotificationClient({ baseUrl: BASE, fetchImpl: fetch.impl });

  const result = await client.markRead(NOTIFICATION, USER, { requestId: REQUEST_ID });

  assert.deepEqual(result, { id: NOTIFICATION, readAt: '2026-12-09T09:40:00.000Z' });
  assert.equal(fetch.calls.length, 1);
  const [call] = fetch.calls;
  assert.equal(call.url, `${BASE}/internal/notifications/${NOTIFICATION}/read`);
  assert.equal(call.method, 'PATCH');
  assert.equal(call.headers['X-Request-Id'], REQUEST_ID);
  assert.deepEqual(call.body, { userId: USER });
});

test('markRead maps a 404 to NotificationNotFoundError and other failures to NotificationServiceError', async () => {
  const notFound = createNotificationClient({ baseUrl: BASE, fetchImpl: fakeFetch(404, { code: 'NOT_FOUND' }).impl });
  await assert.rejects(notFound.markRead(NOTIFICATION, USER), NotificationNotFoundError);

  const failing = createNotificationClient({ baseUrl: BASE, fetchImpl: fakeFetch(500, {}).impl });
  await assert.rejects(failing.markRead(NOTIFICATION, USER), NotificationServiceError);

  const badBody = createNotificationClient({ baseUrl: BASE, fetchImpl: fakeFetch(200, { id: NOTIFICATION }).impl });
  await assert.rejects(badBody.markRead(NOTIFICATION, USER), /invalid response body/);

  const unreachable = createNotificationClient({
    baseUrl: BASE,
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(unreachable.markRead(NOTIFICATION, USER), /unreachable/);
});

test('markAllRead sends POST /internal/notifications/read-all and returns updatedCount', async () => {
  const fetch = fakeFetch(200, { updatedCount: 0 });
  const client = createNotificationClient({ baseUrl: BASE, fetchImpl: fetch.impl });

  assert.deepEqual(await client.markAllRead(USER, { requestId: REQUEST_ID }), { updatedCount: 0 });
  const [call] = fetch.calls;
  assert.equal(call.url, `${BASE}/internal/notifications/read-all`);
  assert.equal(call.method, 'POST');
  assert.deepEqual(call.body, { userId: USER });

  // read-all has no 404 of its own: any status but 200 is the service failing.
  const notFound = createNotificationClient({ baseUrl: BASE, fetchImpl: fakeFetch(404, {}).impl });
  await assert.rejects(notFound.markAllRead(USER), NotificationServiceError);
  const negative = createNotificationClient({ baseUrl: BASE, fetchImpl: fakeFetch(200, { updatedCount: -1 }).impl });
  await assert.rejects(negative.markAllRead(USER), /invalid response body/);
});
