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

function toDevice(doc) {
  if (!doc) return null;
  const { _id, userId, deviceKey, userAgent, lastSeenAt, createdAt } = doc;
  return { id: hex(_id), userId: hex(userId), deviceKey, userAgent: userAgent ?? null, lastSeenAt, createdAt };
}

function toComplaint(doc) {
  if (!doc) return null;
  const { _id, userId, messageId, statusHistory, ...fields } = doc;
  delete fields.lastSyncedAt;
  return { ...fields, id: hex(_id), userId: hex(userId), messageId: hex(messageId), statusHistory: statusHistory ?? [] };
}

/** @param {import('mongodb').Db} db */
export function createMongoStore(db) {
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const devices = db.collection('devices');
  const complaints = db.collection('complaints');
  const auditLogs = db.collection('audit_logs');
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
