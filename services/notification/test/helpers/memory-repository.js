// src/repository.js arayüzünün bellekteki karşılığı. Birim testleri MongoDB'siz koşar;
// aynı davranış test/mongo.integration.test.js içinde gerçek veritabanında da denenir.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const TEMPLATES = JSON.parse(
  readFileSync(new URL('../../templates/notification-templates.json', import.meta.url), 'utf8'),
);

const newId = () => randomBytes(12).toString('hex');
const clone = (value) => structuredClone(value);

export function createMemoryRepository({ users = [], groups = [], templates = TEMPLATES } = {}) {
  const state = {
    users: users.map(clone),
    groups: groups.map(clone),
    templates: templates.map(clone),
    notifications: [],
  };
  const pickUser = (u) => (u ? { id: u.id, fullName: u.fullName, email: u.email, preferences: u.preferences } : null);

  return {
    state,

    async findUserById(id) {
      return pickUser(state.users.find((u) => u.id === id));
    },
    async findUserByEmail(email) {
      return pickUser(state.users.find((u) => u.email === email.toLowerCase()));
    },
    async findGuardiansOf(protectedUserId) {
      const ids = new Set();
      for (const group of state.groups) {
        if (!group.members.some((m) => m.userId === protectedUserId && m.role === 'protected')) continue;
        for (const m of group.members) if (m.role === 'guardian' && m.userId !== protectedUserId) ids.add(m.userId);
      }
      return state.users.filter((u) => ids.has(u.id)).map(pickUser).sort((a, b) => a.id.localeCompare(b.id));
    },
    async findInvite(groupId, token) {
      const group = state.groups.find((g) => g.id === groupId);
      if (!group) return null;
      return { groupName: group.name, expiresAt: group.invites?.find((i) => i.token === token)?.expiresAt ?? null };
    },
    async findTemplate(eventType, channel) {
      return clone(state.templates.find((t) => t.eventType === eventType && t.channel === channel) ?? null);
    },
    async insertNotificationOnce(doc) {
      const existing = state.notifications.find((n) => n.dedupeKey === doc.dedupeKey);
      if (existing) return { id: existing.id, inserted: false, status: existing.status };
      const id = newId();
      state.notifications.push({ ...clone(doc), id });
      return { id, inserted: true, status: doc.status };
    },
    async findNotification(id) {
      return clone(state.notifications.find((n) => n.id === id) ?? null);
    },
    async claimDueEmail(now, leaseUntil) {
      const due = state.notifications
        .filter((n) => n.status === 'queued' && n.nextAttemptAt <= now)
        .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt)[0];
      if (!due) return null;
      due.nextAttemptAt = leaseUntil;
      return clone(due);
    },
    async recordAttempt(id, fields) {
      const n = state.notifications.find((x) => x.id === id && x.status === 'queued');
      if (n) Object.assign(n, clone(fields));
    },
    async markRead(id, userId, now) {
      const n = state.notifications.find((x) => x.id === id && x.userId === userId && x.channel === 'in_app');
      if (!n) return null;
      n.readAt ??= now;
      return { id: n.id, readAt: n.readAt };
    },
    async markAllRead(userId, now) {
      const unread = state.notifications.filter((x) => x.userId === userId && x.channel === 'in_app' && x.readAt === null);
      for (const n of unread) n.readAt = now;
      return unread.length;
    },
  };
}
