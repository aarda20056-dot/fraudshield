// Complaint status sync (K3-08) against the real complaint-soap service (in
// this process, test/helpers/complaintSoapServer.js). The institution's status
// is moved the way its advance-status script does (repository.setStatus), then
// one round is run by hand. The suite runs on the in-memory store and, when
// TEST_MONGO_URI is set (CI), on MongoDB with Kişi 4's validators.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { createComplaintSoapClient } from '../src/clients/complaintSoapClient.js';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { createMongoStore } from '../src/data/mongoStore.js';
import { createComplaintStatusSync } from '../src/jobs/complaintStatusSync.js';
import { startComplaintSoap } from './helpers/complaintSoapServer.js';
import { createMemoryLogger, USER_ID } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

const TARGETS = [
  { name: 'in-memory store', open: async () => ({ store: createMemoryStore(), close: async () => {} }) },
  {
    name: 'MongoDB (Kişi 4 validators)',
    skip: TEST_MONGO_URI ? false : 'TEST_MONGO_URI is not set',
    async open() {
      const database = await openTestDatabase();
      return { store: Object.assign(createMongoStore(database.db), { reset: database.clear }), close: database.close };
    },
  },
];

/** Notification service stand-in: records events, fails while `fail` is set. */
function fakeNotifications() {
  return {
    events: [],
    fail: false,
    async send(event, { requestId } = {}) {
      if (this.fail) throw new Error('notification service: unreachable');
      this.events.push({ ...structuredClone(event), requestId });
      return { notificationIds: ['6650a0000000000000000141'], recipientCount: 1 };
    },
  };
}

for (const target of TARGETS) {
  describe(`complaint status sync on the ${target.name}`, { skip: target.skip }, () => {
    let env;
    let store;
    let service;
    let soapClient;
    const notifications = fakeNotifications();
    const { logger, lines } = createMemoryLogger();
    let counter = 0;

    before(async () => {
      env = await target.open();
      store = env.store;
      service = await startComplaintSoap();
      soapClient = createComplaintSoapClient({ endpoint: service.endpoint, timeoutMs: 1_000 });
    });
    after(async () => {
      await service.stop().catch(() => {});
      await env?.close();
    });
    beforeEach(async () => {
      await store.reset();
      notifications.events.length = 0;
      notifications.fail = false;
    });

    const sync = () => createComplaintStatusSync({ store, complaintSoapClient: soapClient, notificationClient: notifications, logger });

    /** A complaint filed through the real SOAP call and stored as the complaints module would: received. */
    async function fileComplaint() {
      counter += 1;
      const clientReferenceNo = `6650a0000000000000000${(0x200 + counter).toString(16)}`;
      const created = await soapClient.createComplaint({
        clientReferenceNo,
        reportedNumber: '+905550000123',
        messageText: 'Hesabınız askıya alındı, şifrenizi giriniz.',
        category: 'credential-request',
        reporterId: USER_ID,
      });
      const at = new Date('2026-12-12T09:00:00Z');
      return store.complaints.insert({
        userId: USER_ID,
        messageId: clientReferenceNo,
        reportedNumber: '+905550000123',
        category: 'credential-request',
        clientReferenceNo,
        complaintNo: created.complaintNo,
        status: 'received',
        statusHistory: [
          { status: 'pending', at, note: null },
          { status: 'received', at, note: 'CreateComplaint OK' },
        ],
        rawSoapEnvelope: created.rawSoapEnvelope,
        createdAt: at,
        updatedAt: at,
      });
    }

    /** The institution side, as services/complaint-soap/scripts/advance-status.js moves it. */
    const advance = (complaintNo, from, to, at = new Date()) => service.repository.setStatus(complaintNo, from, to, at);

    test('a status moved on the institution side is synced: status, statusHistory and a notification with the round id', async () => {
      const complaint = await fileComplaint();
      await advance(complaint.complaintNo, 'RECEIVED', 'IN_REVIEW');

      const summary = await sync().runOnce();
      assert.deepEqual(summary, { checked: 1, changed: 1, notified: 1, faults: 0, unreachable: false });

      const stored = await store.complaints.findById(complaint.id);
      assert.equal(stored.status, 'in_review');
      assert.deepEqual(stored.statusHistory.at(-1).status, 'in_review');
      assert.equal(stored.statusHistory.at(-1).note, 'GetComplaintStatus: IN_REVIEW');
      assert.equal(stored.statusHistory.length, 3);

      const [event] = notifications.events;
      assert.deepEqual(
        { eventType: event.eventType, userId: event.userId, payload: event.payload },
        {
          eventType: 'COMPLAINT_STATUS_CHANGED',
          userId: USER_ID,
          payload: { complaintId: complaint.id, complaintNo: complaint.complaintNo, status: 'in_review' },
        },
      );
      // The same request id in the SOAP call (complaint-soap's log) and in the notification.
      assert.ok(service.logLines.some((line) => line.requestId === event.requestId), 'complaint-soap logged the round id');
    });

    test('in_review then resolved: one row per change; a resolved complaint is not asked again', async () => {
      const complaint = await fileComplaint();
      const job = sync();
      await advance(complaint.complaintNo, 'RECEIVED', 'IN_REVIEW');
      await job.runOnce();
      await advance(complaint.complaintNo, 'IN_REVIEW', 'RESOLVED');
      await job.runOnce();

      const stored = await store.complaints.findById(complaint.id);
      assert.equal(stored.status, 'resolved');
      assert.deepEqual(stored.statusHistory.map((row) => row.status), ['pending', 'received', 'in_review', 'resolved']);
      assert.deepEqual(notifications.events.map((e) => e.payload.status), ['in_review', 'resolved']);
      assert.deepEqual(await job.runOnce(), { checked: 0, changed: 0, notified: 0, faults: 0, unreachable: false });
    });

    test('no change on the institution side writes nothing and notifies nobody', async () => {
      const complaint = await fileComplaint();
      const summary = await sync().runOnce();
      assert.equal(summary.changed, 0);
      assert.equal((await store.complaints.findById(complaint.id)).statusHistory.length, 2);
      assert.deepEqual(notifications.events, []);
    });

    test('an unreachable institution stops the round; no complaint becomes failed', async () => {
      const first = await fileComplaint();
      const second = await fileComplaint();
      await service.stop();
      try {
        const summary = await sync().runOnce();
        assert.equal(summary.unreachable, true);
        assert.equal(summary.checked, 1, 'the round stops at the first unreachable call');
        for (const complaint of [first, second]) {
          assert.equal((await store.complaints.findById(complaint.id)).status, 'received');
        }
        assert.ok(lines.some((line) => line.msg === 'complaint status sync stopped: institution unreachable'));
      } finally {
        await service.start();
      }
      // Back up: the next round works without rebuilding anything.
      await advance(first.complaintNo, 'RECEIVED', 'IN_REVIEW');
      assert.equal((await sync().runOnce()).changed, 1);
    });

    test('a Fault for one complaint skips it, the others are synced', async () => {
      const unknown = await fileComplaint();
      service.repository.docs.splice(service.repository.docs.findIndex((d) => d.complaintNo === unknown.complaintNo), 1);
      const known = await fileComplaint();
      await advance(known.complaintNo, 'RECEIVED', 'REJECTED');

      const summary = await sync().runOnce();
      assert.equal(summary.faults, 1);
      assert.equal(summary.changed, 1);
      assert.equal((await store.complaints.findById(unknown.id)).status, 'received');
      assert.equal((await store.complaints.findById(known.id)).status, 'rejected');
    });

    test('a failed notification does not stop the sync', async () => {
      const first = await fileComplaint();
      const second = await fileComplaint();
      await advance(first.complaintNo, 'RECEIVED', 'IN_REVIEW');
      await advance(second.complaintNo, 'RECEIVED', 'IN_REVIEW');
      notifications.fail = true;

      const summary = await sync().runOnce();
      assert.equal(summary.changed, 2);
      assert.equal(summary.notified, 0);
      for (const complaint of [first, second]) {
        assert.equal((await store.complaints.findById(complaint.id)).status, 'in_review');
      }
      assert.ok(lines.some((line) => line.msg === 'complaint status notification failed'));
    });

    test('a round that finds the previous one still running is skipped', async () => {
      const complaint = await fileComplaint();
      await advance(complaint.complaintNo, 'RECEIVED', 'IN_REVIEW');
      const job = sync();
      const [first, second] = await Promise.all([job.runOnce(), job.runOnce()]);
      assert.equal(first.changed, 1);
      assert.deepEqual(second, { skipped: true });
      assert.equal((await store.complaints.findById(complaint.id)).statusHistory.length, 3);
    });

    test('statusHistory[].at is the institution updatedAt (soap-examples §6), one per change', async () => {
      const complaint = await fileComplaint();
      const job = sync();
      const inReviewAt = new Date('2026-12-12T10:15:00.000Z');
      const resolvedAt = new Date('2026-12-12T14:40:00.000Z');
      await advance(complaint.complaintNo, 'RECEIVED', 'IN_REVIEW', inReviewAt);
      await job.runOnce();
      await advance(complaint.complaintNo, 'IN_REVIEW', 'RESOLVED', resolvedAt);
      await job.runOnce();

      const rows = (await store.complaints.findById(complaint.id)).statusHistory.slice(-2);
      assert.deepEqual(
        rows.map((row) => ({ status: row.status, at: new Date(row.at).toISOString() })),
        [
          { status: 'in_review', at: inReviewAt.toISOString() },
          { status: 'resolved', at: resolvedAt.toISOString() },
        ],
      );
    });

    test('more open complaints than one batch: every one is asked in turn, the never-asked ones first', async () => {
      const total = 105;
      const filed = [];
      for (let i = 0; i < total; i += 1) filed.push(await fileComplaint());
      const asked = [];
      const recordingClient = {
        getComplaintStatus(complaintNo, options) {
          asked.push(complaintNo);
          return soapClient.getComplaintStatus(complaintNo, options);
        },
      };
      const job = createComplaintStatusSync({ store, complaintSoapClient: recordingClient, notificationClient: notifications, logger });

      assert.equal((await job.runOnce()).checked, 100);
      const firstRound = new Set(asked);
      const missed = filed.map((c) => c.complaintNo).filter((no) => !firstRound.has(no));
      assert.equal(missed.length, total - 100);

      asked.length = 0;
      assert.equal((await job.runOnce()).checked, 100);
      assert.deepEqual(new Set(asked.slice(0, missed.length)), new Set(missed), 'the complaints left out of round 1 come first');
      // A status change on a complaint asked in round 1 is still picked up.
      const late = filed.find((c) => firstRound.has(c.complaintNo) && !asked.includes(c.complaintNo));
      await advance(late.complaintNo, 'RECEIVED', 'IN_REVIEW');
      await job.runOnce();
      assert.equal((await store.complaints.findById(late.id)).status, 'in_review');
    });

    test('a change made meanwhile is not overwritten', async () => {
      const complaint = await fileComplaint();
      await advance(complaint.complaintNo, 'RECEIVED', 'IN_REVIEW');
      // The complaints module moved it first (for example to failed on a retry).
      assert.equal(
        await store.complaints.applyStatusChange({ id: complaint.id, from: 'received', to: 'in_review', at: new Date(), note: 'elsewhere' }),
        true,
      );
      assert.equal(
        await store.complaints.applyStatusChange({ id: complaint.id, from: 'received', to: 'resolved', at: new Date(), note: 'stale' }),
        false,
      );
      assert.equal((await sync().runOnce()).changed, 0);
      assert.deepEqual(notifications.events, []);
    });
  });
}
