// MongoDB access of the gateway's auth data, with the official driver.
//
// packages/db-models (Kişi 4, K4-04) is not there yet; when it arrives only
// this file changes. Every document written here must pass the validators of
// db/init/01-collections.js (K4-03); test/store.test.js applies them to its
// test database and runs the same checks as for the in-memory store.
//
// Outside this file ids are 24-hex strings and dates are Date objects.
import { ObjectId } from 'mongodb';
import { DuplicateEmailError } from './errors.js';

const DUPLICATE_KEY = 11000;
const oid = (id) => (id instanceof ObjectId ? id : ObjectId.createFromHexString(id));
const hex = (id) => (id ? id.toHexString() : null);

function toUser(doc) {
  if (!doc) return null;
  const { _id, email, passwordHash, fullName, role, preferences, createdAt, updatedAt, lastLoginAt } = doc;
  return {
    id: hex(_id), email, passwordHash, fullName, role, preferences, createdAt,
    updatedAt: updatedAt ?? createdAt, lastLoginAt: lastLoginAt ?? null,
  };
}

function toSession(doc) {
  if (!doc) return null;
  const { userId, deviceId, refreshTokenHash, expiresAt, createdAt } = doc;
  return { userId: hex(userId), deviceId: hex(deviceId ?? null), refreshTokenHash, expiresAt, createdAt };
}

function toFamilyGroup(doc) {
  if (!doc) return null;
  const { _id, name, ownerId, members = [], invites = [], createdAt, updatedAt } = doc;
  return {
    id: hex(_id),
    name,
    ownerId: hex(ownerId),
    members: members.map(({ userId, role, joinedAt }) => ({ userId: hex(userId), role, joinedAt })),
    invites: invites.map(({ email, token, role, expiresAt, acceptedAt }) => ({
      email, token, role, expiresAt, acceptedAt: acceptedAt ?? null,
    })),
    createdAt,
    updatedAt: updatedAt ?? createdAt,
  };
}

function toComplaint(doc) {
  if (!doc) return null;
  // lastSyncedAt is the sync job's bookkeeping, not part of the complaint.
  const { _id, userId, messageId, statusHistory = [], ...rest } = doc;
  delete rest.lastSyncedAt;
  return { ...rest, id: hex(_id), userId: hex(userId), messageId: hex(messageId), statusHistory };
}

/** An open invite: not accepted and not expired at `now`. */
const openInvite = (email, now) => ({ email, acceptedAt: null, expiresAt: { $gt: now } });

function toNotification(doc) {
  const { _id, eventType, channel, title, body, payload, readAt, createdAt } = doc;
  return { id: hex(_id), eventType, channel, title, body, payload, readAt: readAt ?? null, createdAt };
}

function toMessage(doc) {
  const { _id, userId, text, analysis, createdAt } = doc;
  return { id: hex(_id), userId: hex(userId), text, analysis, createdAt };
}

function toDevice(doc) {
  if (!doc) return null;
  const { _id, userId, deviceKey, userAgent, lastSeenAt, createdAt } = doc;
  return { id: hex(_id), userId: hex(userId), deviceKey, userAgent: userAgent ?? null, lastSeenAt, createdAt };
}

/** @param {import('mongodb').Db} db */
export function createMongoStore(db) {
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const devices = db.collection('devices');
  const complaints = db.collection('complaints');
  const auditLogs = db.collection('audit_logs');
  const familyGroups = db.collection('family_groups');
  const notifications = db.collection('notifications');
  const messages = db.collection('messages');
  const MAX_TIME_MS = 2_000;

  return {
    kind: 'mongo',

    users: {
      async insert({ id, email, passwordHash, fullName, role = 'user', preferences, createdAt }) {
        const doc = {
          ...(id && { _id: oid(id) }),
          email, passwordHash, fullName, role, preferences,
          lastLoginAt: null, createdAt, updatedAt: createdAt,
        };
        try {
          const { insertedId } = await users.insertOne(doc);
          return toUser({ ...doc, _id: insertedId });
        } catch (err) {
          if (err.code === DUPLICATE_KEY) throw new DuplicateEmailError();
          throw err;
        }
      },
      async findByEmail(email) {
        return toUser(await users.findOne({ email }, { maxTimeMS: MAX_TIME_MS }));
      },
      async findById(id) {
        return toUser(await users.findOne({ _id: oid(id) }, { maxTimeMS: MAX_TIME_MS }));
      },
      async markLogin(id, at) {
        return toUser(
          await users.findOneAndUpdate(
            { _id: oid(id) },
            { $set: { lastLoginAt: at, updatedAt: at } },
            { returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
          ),
        );
      },
      async updateFullName(id, fullName, at) {
        return toUser(
          await users.findOneAndUpdate(
            { _id: oid(id) },
            { $set: { fullName, updatedAt: at } },
            { returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
          ),
        );
      },
      // The only writer of users.preferences (PUT /users/me/notification-preferences).
      async updatePreferences(id, preferences, at) {
        return toUser(
          await users.findOneAndUpdate(
            { _id: oid(id) },
            { $set: { preferences, updatedAt: at } },
            { returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
          ),
        );
      },
    },

    sessions: {
      async create({ userId, deviceId, refreshTokenHash, expiresAt, createdAt }) {
        await sessions.insertOne({
          userId: oid(userId),
          deviceId: deviceId ? oid(deviceId) : null,
          refreshTokenHash,
          expiresAt,
          createdAt,
        });
      },
      // Deleting and reading in one step makes a refresh token single-use even
      // when two requests race. The TTL monitor runs about once a minute, so
      // the expiry is checked here as well.
      async consume(refreshTokenHash, now) {
        const doc = await sessions.findOneAndDelete({ refreshTokenHash }, { maxTimeMS: MAX_TIME_MS });
        return doc && doc.expiresAt > now ? toSession(doc) : null;
      },
      async remove(refreshTokenHash) {
        await sessions.deleteOne({ refreshTokenHash });
      },
      async findByHash(refreshTokenHash) {
        return toSession(await sessions.findOne({ refreshTokenHash }, { maxTimeMS: MAX_TIME_MS }));
      },
    },

    devices: {
      // {userId, deviceKey} is unique (index in db/init/01-collections.js), so
      // two logins from the same device leave one document.
      async upsert({ userId, deviceKey, userAgent, at }) {
        return toDevice(
          await devices.findOneAndUpdate(
            { userId: oid(userId), deviceKey },
            {
              // The validator types userAgent as a string: it is left out, not null, when unknown.
              $set: { lastSeenAt: at, ...(userAgent && { userAgent }) },
              $setOnInsert: { createdAt: at },
            },
            { upsert: true, returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
          ),
        );
      },
      async listByUser(userId, { page, limit }) {
        const filter = { userId: oid(userId) };
        const [docs, total] = await Promise.all([
          devices
            .find(filter, { maxTimeMS: MAX_TIME_MS })
            .sort({ lastSeenAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .toArray(),
          devices.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
        ]);
        return { items: docs.map(toDevice), total };
      },
    },

    // family_groups (K3-07). members[] and invites[] are embedded; every change
    // to them is a single-document update, so no transaction is needed
    // (docs/nosql/data-model.md §2.3).
    familyGroups: {
      // One group per owner: the upsert finds the owner's group or creates it.
      // { created: false } means the owner already had one. Two simultaneous
      // first requests are kept to one group by the unique { ownerId: 1 }
      // index (db/init/01-collections.js, added by Kişi 4 in #138): MongoDB
      // retries the losing upsert itself, and if a duplicate-key error still
      // comes back the existing group is returned, so the caller answers 409.
      async createForOwner({ id, name, ownerId, joinedAt }) {
        let result;
        try {
          result = await familyGroups.findOneAndUpdate(
            { ownerId: oid(ownerId) },
            {
              $setOnInsert: {
                ...(id && { _id: oid(id) }),
                name,
                members: [{ userId: oid(ownerId), role: 'protected', joinedAt }],
                invites: [],
                createdAt: joinedAt,
                updatedAt: joinedAt,
              },
            },
            { upsert: true, returnDocument: 'after', includeResultMetadata: true, maxTimeMS: MAX_TIME_MS },
          );
        } catch (err) {
          if (err?.code !== DUPLICATE_KEY) throw err;
          const existing = await familyGroups.findOne({ ownerId: oid(ownerId) }, { maxTimeMS: MAX_TIME_MS });
          if (!existing) throw err;
          return { group: toFamilyGroup(existing), created: false };
        }
        return { group: toFamilyGroup(result.value), created: !result.lastErrorObject?.updatedExisting };
      },
      async findById(id) {
        return toFamilyGroup(await familyGroups.findOne({ _id: oid(id) }, { maxTimeMS: MAX_TIME_MS }));
      },
      async listByMember(userId) {
        const docs = await familyGroups
          .find({ 'members.userId': oid(userId) }, { maxTimeMS: MAX_TIME_MS })
          .sort({ createdAt: 1, _id: 1 })
          .toArray();
        return docs.map(toFamilyGroup);
      },
      async findByInviteToken(token) {
        return toFamilyGroup(await familyGroups.findOne({ 'invites.token': token }, { maxTimeMS: MAX_TIME_MS }));
      },
      // Adds the invite unless the same e-mail already has an open one; false
      // when it has (also when two invites race).
      async addInvite(groupId, invite, now) {
        const { matchedCount } = await familyGroups.updateOne(
          { _id: oid(groupId), invites: { $not: { $elemMatch: openInvite(invite.email, now) } } },
          { $push: { invites: { ...invite, acceptedAt: null } }, $set: { updatedAt: now } },
          { maxTimeMS: MAX_TIME_MS },
        );
        return matchedCount === 1;
      },
      async removeInvite(groupId, token, now) {
        await familyGroups.updateOne(
          { _id: oid(groupId) },
          { $pull: { invites: { token } }, $set: { updatedAt: now } },
          { maxTimeMS: MAX_TIME_MS },
        );
      },
      // Accepting is one atomic update: the filter requires the token to be
      // open and the user not to be a member yet, the update marks the invite
      // and pushes the member. Two accepts of the same token leave one member.
      async acceptInvite({ token, userId, now }) {
        const doc = await familyGroups.findOneAndUpdate(
          {
            invites: { $elemMatch: { token, acceptedAt: null, expiresAt: { $gt: now } } },
            'members.userId': { $ne: oid(userId) },
          },
          {
            $push: { members: { userId: oid(userId), role: 'guardian', joinedAt: now } },
            $set: { 'invites.$[invite].acceptedAt': now, updatedAt: now },
          },
          { arrayFilters: [{ 'invite.token': token }], returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
        );
        return toFamilyGroup(doc);
      },
      // Removes a member; the owner can never be pulled out. False when the
      // user was not a member (any more).
      async removeMember(groupId, userId, now) {
        const { modifiedCount } = await familyGroups.updateOne(
          { _id: oid(groupId), ownerId: { $ne: oid(userId) }, 'members.userId': oid(userId) },
          { $pull: { members: { userId: oid(userId) } }, $set: { updatedAt: now } },
          { maxTimeMS: MAX_TIME_MS },
        );
        return modifiedCount === 1;
      },
      /** Seeds a group as it is (tests and fixtures). */
      async insert({ id, name, ownerId, members, invites = [], createdAt }) {
        const doc = {
          ...(id && { _id: oid(id) }),
          name,
          ownerId: oid(ownerId),
          members: members.map((member) => ({ ...member, userId: oid(member.userId) })),
          invites: invites.map((invite) => ({ acceptedAt: null, ...invite })),
          createdAt,
          updatedAt: createdAt,
        };
        const { insertedId } = await familyGroups.insertOne(doc);
        return toFamilyGroup({ ...doc, _id: insertedId });
      },
    },

    // complaints: the status sync of K3-08 reads open complaints and writes
    // their status changes. Creating and listing complaints is Kişi 2's
    // complaints module (K2-09), which adds its functions here.
    complaints: {
      async list(userId, { page, limit }) {
        const filter = { userId: oid(userId) };
        const [docs, total] = await Promise.all([
          complaints.find(filter, { projection: { rawSoapEnvelope: 0 }, maxTimeMS: MAX_TIME_MS })
            .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
          complaints.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
        ]);
        return { items: docs.map(toComplaint), total };
      },
      async get(userId, id) {
        return toComplaint(await complaints.findOne({ _id: oid(id), userId: oid(userId) }, { maxTimeMS: MAX_TIME_MS }));
      },
      async reserve(userId, messageId, fields, at) {
        const key = { userId: oid(userId), messageId: oid(messageId) };
        const pending = { status: 'pending', at, note: null };
        const doc = { ...key, ...fields, status: 'pending', statusHistory: [pending], createdAt: at, updatedAt: at };
        try {
          const { insertedId } = await complaints.insertOne(doc);
          return { complaint: toComplaint({ ...doc, _id: insertedId }), created: true };
        } catch (error) {
          if (error.code !== DUPLICATE_KEY) throw error;
          const retried = await complaints.findOneAndUpdate({ ...key, status: 'failed' }, {
            $set: { status: 'pending', updatedAt: at }, $push: { statusHistory: pending },
          }, { returnDocument: 'after', maxTimeMS: MAX_TIME_MS });
          if (retried) return { complaint: toComplaint(retried), created: false };
          const existing = await complaints.findOne(key, { maxTimeMS: MAX_TIME_MS });
          if (!existing) throw error;
          return { conflict: toComplaint(existing) };
        }
      },
      async finishSubmission(id, { status, at, note, complaintNo, rawSoapEnvelope }) {
        return toComplaint(await complaints.findOneAndUpdate({ _id: oid(id), status: 'pending' }, {
          $set: { status, updatedAt: at, rawSoapEnvelope, ...(complaintNo && { complaintNo }) },
          $push: { statusHistory: { status, at, note } },
        }, { returnDocument: 'after', maxTimeMS: MAX_TIME_MS }));
      },
      // Complaints the institution still works on: received or in_review,
      // with a complaintNo. Oldest change first, so that every complaint gets
      // its turn when there are more than `limit`.
      async listOpenForSync({ limit }) {
        const docs = await complaints
          .find(
            { status: { $in: ['received', 'in_review'] }, complaintNo: { $type: 'string' } },
            { projection: { userId: 1, complaintNo: 1, status: 1 }, maxTimeMS: MAX_TIME_MS },
          )
          // Least recently asked first; a complaint never asked (no
          // lastSyncedAt) sorts before all others. Every asked complaint gets
          // lastSyncedAt (markSynced), so a batch never sticks on the same
          // `limit` complaints and all open ones are asked in turn.
          .sort({ lastSyncedAt: 1, _id: 1 })
          .limit(limit)
          .toArray();
        return docs.map(({ _id, userId, complaintNo, status }) => ({ id: hex(_id), userId: hex(userId), complaintNo, status }));
      },
      // Writes a status change only if the complaint is still in `from`, so a
      // change made meanwhile (by the complaints module or another round) is
      // never overwritten. True when written.
      async applyStatusChange({ id, from, to, at, note }) {
        const { modifiedCount } = await complaints.updateOne(
          { _id: oid(id), status: from },
          { $set: { status: to, updatedAt: at }, $push: { statusHistory: { status: to, at, note: note ?? null } } },
          { maxTimeMS: MAX_TIME_MS },
        );
        return modifiedCount === 1;
      },
      /** Records that the institution was asked about this complaint (sync order). */
      async markSynced({ id, at }) {
        await complaints.updateOne({ _id: oid(id) }, { $set: { lastSyncedAt: at } }, { maxTimeMS: MAX_TIME_MS });
      },
      async findById(id) {
        return toComplaint(await complaints.findOne({ _id: oid(id) }, { maxTimeMS: MAX_TIME_MS }));
      },
      /** Seeds a complaint as it is (tests and fixtures). */
      async insert({ id, userId, messageId, ...fields }) {
        const doc = { ...(id && { _id: oid(id) }), userId: oid(userId), messageId: oid(messageId), ...fields };
        const { insertedId } = await complaints.insertOne(doc);
        return toComplaint({ ...doc, _id: insertedId });

      },
    },

    // notifications: gateway_rw only reads; the notification service is the
    // only writer (readAt included). insert() is for the tests.
    // The list uses the {userId: 1, channel: 1, createdAt: -1} index (db/init/02-indexes.js).
    // The sort is createdAt alone, without an _id tie-break, so that the index
    // gives the order and the query reads only one page of keys (explain:
    // LIMIT > FETCH > IXSCAN, 20 keys for 20 items; with _id it adds a SORT).
    notifications: {
      async listInApp(userId, { page, limit }) {
        const filter = { userId: oid(userId), channel: 'in_app' };
        const [docs, total] = await Promise.all([
          notifications
            .find(filter, { maxTimeMS: MAX_TIME_MS })
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .toArray(),
          notifications.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
        ]);
        return { items: docs.map(toNotification), total };
      },
      async insert({ id, userId, readAt = null, ...fields }) {
        const doc = { ...(id && { _id: oid(id) }), userId: oid(userId), readAt, ...fields };
        const { insertedId } = await notifications.insertOne(doc);
        return toNotification({ ...doc, _id: insertedId });
      },
    },

    // messages: written by the messages module (Kişi 2). GET /family-alerts
    // reads the high-risk messages of the protected members, each from the
    // moment the guardian joined (notification-contract.md §8.1). With the
    // {userId: 1, 'analysis.riskLevel': 1, createdAt: -1} index each $or branch
    // is one index range and the branches are merged in order (SORT_MERGE);
    // the sort is createdAt alone for the same reason as above.
    messages: {
      async listHighRisk(windows, { page, limit }) {
        if (windows.length === 0) return { items: [], total: 0 };
        const filter = {
          $or: windows.map(({ userId, since }) => ({
            userId: oid(userId),
            'analysis.riskLevel': 'high',
            createdAt: { $gt: since },
          })),
        };
        const [docs, total] = await Promise.all([
          messages
            .find(filter, { projection: { userId: 1, text: 1, analysis: 1, createdAt: 1 }, maxTimeMS: MAX_TIME_MS })
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .toArray(),
          messages.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
        ]);
        return { items: docs.map(toMessage), total };
      },
      async insert({ id, userId, ...fields }) {
        const doc = { ...(id && { _id: oid(id) }), userId: oid(userId), ...fields };
        const { insertedId } = await messages.insertOne(doc);
        return toMessage({ ...doc, _id: insertedId });
      },
    },

    auditLogs: {
      async insert({ actorId, actorRole, action, resource, details, requestId, ip, at }) {
        await auditLogs.insertOne({
          actorId: actorId ? oid(actorId) : null,
          actorRole: actorRole ?? null,
          action,
          resource,
          details,
          ...(requestId && { requestId }),
          ...(ip && { ip }),
          at,
        });
      },
      async list() {
        const docs = await auditLogs.find({}, { maxTimeMS: MAX_TIME_MS }).sort({ at: 1, _id: 1 }).toArray();
        return docs.map(({ _id, actorId, ...rest }) => ({ ...rest, actorId: hex(actorId ?? null) }));
      },
    },
  };
}
