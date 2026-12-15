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
  let familyGroups = new Map();
  let notifications = new Map();
  let messages = new Map();

  const isOpenInvite = (invite, now) => invite.acceptedAt === null && invite.expiresAt > now;
  const isMember = (group, userId) => group.members.some((member) => member.userId === userId);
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
      familyGroups = new Map();
      notifications = new Map();
      messages = new Map();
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
      async updatePreferences(id, preferences, at) {
        const user = users.get(id);
        if (!user) return null;
        Object.assign(user, { preferences: copy(preferences), updatedAt: at });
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

    familyGroups: {
      async createForOwner({ id = newId(), name, ownerId, joinedAt }) {
        const existing = [...familyGroups.values()].find((group) => group.ownerId === ownerId);
        if (existing) return { group: copy(existing), created: false };
        const group = {
          id, name, ownerId,
          members: [{ userId: ownerId, role: 'protected', joinedAt }],
          invites: [],
          createdAt: joinedAt,
          updatedAt: joinedAt,
        };
        familyGroups.set(id, group);
        return { group: copy(group), created: true };
      },
      async findById(id) {
        const group = familyGroups.get(id);
        return group ? copy(group) : null;
      },
      async listByMember(userId) {
        return copy(
          [...familyGroups.values()]
            .filter((group) => isMember(group, userId))
            .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
        );
      },
      async findByInviteToken(token) {
        const group = [...familyGroups.values()].find((g) => g.invites.some((invite) => invite.token === token));
        return group ? copy(group) : null;
      },
      async addInvite(groupId, invite, now) {
        const group = familyGroups.get(groupId);
        if (!group || group.invites.some((i) => i.email === invite.email && isOpenInvite(i, now))) return false;
        group.invites.push({ ...copy(invite), acceptedAt: null });
        group.updatedAt = now;
        return true;
      },
      async removeInvite(groupId, token, now) {
        const group = familyGroups.get(groupId);
        if (!group) return;
        group.invites = group.invites.filter((invite) => invite.token !== token);
        group.updatedAt = now;
      },
      async acceptInvite({ token, userId, now }) {
        for (const group of familyGroups.values()) {
          const invite = group.invites.find((i) => i.token === token);
          if (!invite) continue;
          if (!isOpenInvite(invite, now) || isMember(group, userId)) return null;
          invite.acceptedAt = now;
          group.members.push({ userId, role: 'guardian', joinedAt: now });
          group.updatedAt = now;
          return copy(group);
        }
        return null;
      },
      async removeMember(groupId, userId, now) {
        const group = familyGroups.get(groupId);
        if (!group || group.ownerId === userId || !isMember(group, userId)) return false;
        group.members = group.members.filter((member) => member.userId !== userId);
        group.updatedAt = now;
        return true;
      },
      async insert({ id = newId(), name, ownerId, members, invites = [], createdAt }) {
        const group = {
          id, name, ownerId,
          members: copy(members),
          invites: invites.map((invite) => ({ acceptedAt: null, ...copy(invite) })),
          createdAt,
          updatedAt: createdAt,
        };
        familyGroups.set(id, group);
        return copy(group);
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
      async listOpenForSync({ limit }) {
        return [...complaints.values()]
          .filter((c) => ['received', 'in_review'].includes(c.status) && typeof c.complaintNo === 'string')
          // Least recently asked first, never asked (no lastSyncedAt) before all (mongoStore).
          .sort((a, b) => (a.lastSyncedAt ?? 0) - (b.lastSyncedAt ?? 0) || a.id.localeCompare(b.id))
          .slice(0, limit)
          .map(({ id, userId, complaintNo, status }) => ({ id, userId, complaintNo, status }));
      },
      async applyStatusChange({ id, from, to, at, note }) {
        const complaint = complaints.get(id);
        if (!complaint || complaint.status !== from) return false;
        complaint.status = to;
        complaint.updatedAt = at;
        complaint.statusHistory.push({ status: to, at, note: note ?? null });
        return true;
      },
      async markSynced({ id, at }) {
        const complaint = complaints.get(id);
        if (complaint) complaint.lastSyncedAt = at;
      },
      async findById(id) {
        const complaint = complaints.get(id);
        if (!complaint) return null;
        const found = copy(complaint);
        delete found.lastSyncedAt; // sync bookkeeping, as in mongoStore
        return found;
      },
      async insert({ id = newId(), ...fields }) {
        complaints.set(id, { id, ...copy(fields) });
        return copy(complaints.get(id));

      },
    },

    // notifications: the gateway only reads (the notification service writes);
    // insert() is for the tests.
    notifications: {
      async listInApp(userId, { page, limit }) {
        const mine = [...notifications.values()]
          .filter((n) => n.userId === userId && n.channel === 'in_app')
          .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
        return { items: copy(mine.slice((page - 1) * limit, page * limit)), total: mine.length };
      },
      async insert({ id = newId(), readAt = null, ...fields }) {
        notifications.set(id, { id, readAt, ...copy(fields) });
        return copy(notifications.get(id));
      },
    },

    // messages: written by the messages module (Kişi 2); the family alerts
    // read the high-risk ones. insert() is for the tests.
    messages: {
      /**
       * High-risk messages of several users, each from its own moment on,
       * newest first: windows = [{ userId, since }].
       */
      async listHighRisk(windows, { page, limit }) {
        const sinceOf = new Map(windows.map(({ userId, since }) => [userId, since]));
        const found = [...messages.values()]
          .filter((m) => sinceOf.has(m.userId) && m.analysis?.riskLevel === 'high' && m.createdAt > sinceOf.get(m.userId))
          .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
        return { items: copy(found.slice((page - 1) * limit, page * limit)), total: found.length };
      },
      async insert({ id = newId(), ...fields }) {
        messages.set(id, { id, ...copy(fields) });
        return copy(messages.get(id));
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
