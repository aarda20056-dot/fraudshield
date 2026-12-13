// In-memory store with the same interface as mongoStore.js. Used by the tests
// that need no database (the contract test among them) and by `npm run dev`
// without MONGO_URI. test/store.test.js runs the same checks against both.
import { randomBytes } from 'node:crypto';
import { DuplicateEmailError } from './errors.js';

const newId = () => randomBytes(12).toString('hex');
const copy = (value) => structuredClone(value);

export function createMemoryStore() {
  let users = new Map();
  let sessions = new Map();
  let devices = new Map();
  let complaints = new Map();
  let auditLogs = [];

  const findUserByEmail = (email) => [...users.values()].find((user) => user.email === email) ?? null;

  return {
    kind: 'memory',

    /** Empties every collection. */
    async reset() {
      users = new Map();
      sessions = new Map();
      devices = new Map();
      complaints = new Map();
      auditLogs = [];
    },

    users: {
      async insert({ id = newId(), email, passwordHash, fullName, role = 'user', preferences, createdAt }) {
        if (findUserByEmail(email)) throw new DuplicateEmailError();
        const user = { id, email, passwordHash, fullName, role, preferences, createdAt, updatedAt: createdAt, lastLoginAt: null };
        users.set(id, user);
        return copy(user);
      },
      async findByEmail(email) {
        const user = findUserByEmail(email);
        return user && copy(user);
      },
      async findById(id) {
        const user = users.get(id);
        return user ? copy(user) : null;
      },
      async markLogin(id, at) {
        const user = users.get(id);
        if (!user) return null;
        Object.assign(user, { lastLoginAt: at, updatedAt: at });
        return copy(user);
      },
      async updateFullName(id, fullName, at) {
        const user = users.get(id);
        if (!user) return null;
        Object.assign(user, { fullName, updatedAt: at });
        return copy(user);
      },
    },

    sessions: {
      async create(session) {
        sessions.set(session.refreshTokenHash, copy(session));
      },
      async consume(refreshTokenHash, now) {
        const session = sessions.get(refreshTokenHash);
        if (!session) return null;
        sessions.delete(refreshTokenHash);
        return session.expiresAt > now ? copy(session) : null;
      },
      async remove(refreshTokenHash) {
        sessions.delete(refreshTokenHash);
      },
      async findByHash(refreshTokenHash) {
        const session = sessions.get(refreshTokenHash);
        return session ? copy(session) : null;
      },
    },

    devices: {
      // `id` only matters when a test seeds a device with a fixed id.
      async upsert({ id = newId(), userId, deviceKey, userAgent, at }) {
        const key = `${userId}:${deviceKey}`;
        let device = devices.get(key);
        if (!device) {
          device = { id, userId, deviceKey, userAgent: null, createdAt: at };
          devices.set(key, device);
        }
        Object.assign(device, { lastSeenAt: at, ...(userAgent && { userAgent }) });
        return copy(device);
      },
      async listByUser(userId, { page, limit }) {
        const mine = [...devices.values()]
          .filter((device) => device.userId === userId)
          .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
        return { items: copy(mine.slice((page - 1) * limit, page * limit)), total: mine.length };
      },
    },

    complaints: {
      async list(userId, { page, limit }) {
        const mine = [...complaints.values()]
          .filter((complaint) => complaint.userId === userId)
          .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
        const items = mine.slice((page - 1) * limit, page * limit).map((complaint) => {
          const item = { ...complaint };
          delete item.rawSoapEnvelope;
          return copy(item);
        });
        return { items, total: mine.length };
      },
      async get(userId, id) {
        const complaint = complaints.get(id.toLowerCase());
        return complaint?.userId === userId ? copy(complaint) : null;
      },
      async reserve(userId, messageId, fields, at) {
        const existing = [...complaints.values()].find((complaint) => complaint.userId === userId && complaint.messageId === messageId);
        const pending = { status: 'pending', at, note: null };
        if (existing) {
          if (existing.status !== 'failed') return { conflict: copy(existing) };
          Object.assign(existing, { status: 'pending', updatedAt: at, statusHistory: [...(existing.statusHistory ?? []), pending] });
          return { complaint: copy(existing), created: false };
        }
        const id = newId();
        const complaint = copy({ id, userId, messageId, ...fields, status: 'pending', statusHistory: [pending], createdAt: at, updatedAt: at });
        complaints.set(id, complaint);
        return { complaint: copy(complaint), created: true };
      },
      async finishSubmission(id, { status, at, note, complaintNo, rawSoapEnvelope }) {
        const complaint = complaints.get(id);
        if (complaint?.status !== 'pending') return null;
        Object.assign(complaint, copy({
          status, updatedAt: at, rawSoapEnvelope, ...(complaintNo && { complaintNo }),
          statusHistory: [...(complaint.statusHistory ?? []), { status, at, note }],
        }));
        return copy(complaint);
      },
    },

    auditLogs: {
      async insert(entry) {
        auditLogs.push(copy(entry));
      },
      async list() {
        return copy(auditLogs);
      },
    },
  };
}
