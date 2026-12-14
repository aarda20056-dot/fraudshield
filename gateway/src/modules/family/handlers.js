// Handlers of the family module (K3-07): the write side of the family flow on
// the store (src/data), family_groups with embedded members[] and invites[].
//
//   - The founder becomes the group's `protected` member; invitees join as
//     `guardian`. Both are membership roles inside a group, not the JWT role
//     (user | admin), which plays no part here.
//   - An invite carries a single-use token (crypto.randomBytes(32), 64 hex)
//     and expires after 7 days. The token appears in no response and no log
//     line: only the invite e-mail, which the notification service sends after
//     the FAMILY_INVITE event, carries it.
//   - When the notification service does not accept the event, the invite is
//     pulled again and the request ends with 502: no half invite remains.
//
//
// GET /family-alerts (K3-09) is the guardian's read side: the high-risk
// messages of the protected members of the groups the requester guards, each
// from the moment the requester joined that group (decisions.md §13.7). The
// source is the messages collection, not notifications, so the guardian's
// notification preferences play no part. The message text is added only when
// the protected member's users.preferences.shareMessageText is true; it is
// given to a guardian nowhere else.
import { randomBytes } from 'node:crypto';
import { AppError, notFound } from '../../lib/errors.js';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const UNKNOWN_MEMBER_NAME = 'Bilinmeyen kullanıcı';

const groupAlreadyExists = (groupId) =>
  new AppError(409, 'FAMILY_GROUP_ALREADY_EXISTS', 'Zaten bir aile grubu kurdunuz.', { groupId });
const onlyOwnerInvites = () =>
  new AppError(403, 'FORBIDDEN', 'Yalnızca grubu kuran kişi davet gönderebilir.');
const invitePending = (email, expiresAt) =>
  new AppError(
    409,
    'FAMILY_INVITE_ALREADY_PENDING',
    'Bu e-posta adresine gönderilmiş, süresi dolmamış bir davet var.',
    { email, expiresAt: expiresAt.toISOString() },
  );
const memberAlreadyExists = () =>
  new AppError(409, 'FAMILY_MEMBER_ALREADY_EXISTS', 'Bu kişi zaten grubun üyesi.');
const inviteAlreadyAccepted = () =>
  new AppError(409, 'FAMILY_INVITE_ALREADY_ACCEPTED', 'Bu davet daha önce kabul edilmiş.');
const inviteEmailMismatch = () =>
  new AppError(403, 'FAMILY_INVITE_EMAIL_MISMATCH', 'Bu davet başka bir e-posta adresine gönderilmiş.');
const cannotRemoveMember = () => new AppError(403, 'FORBIDDEN', 'Bu üyeyi çıkarmaya yetkiniz yok.');
const ownerCannotLeave = () =>
  new AppError(409, 'FAMILY_OWNER_CANNOT_LEAVE', 'Grubu kuran kişi gruptan çıkamaz.');
const notificationUnavailable = () =>
  new AppError(
    502,
    'NOTIFICATION_SERVICE_UNAVAILABLE',
    'Bildirim servisine şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.',
  );

/** E-mail addresses are compared and stored in lower case (as in the auth module). */
const normalizeEmail = (email) => email.trim().toLowerCase();

const isMember = (group, userId) => group.members.some((member) => member.userId === userId);
const isOpen = (invite, now) => invite.acceptedAt === null && invite.expiresAt > now;

/** The FamilyInvite schema of the contract: never the token. */
const toInviteResponse = ({ email, role, expiresAt }) => ({ email, role, expiresAt: expiresAt.toISOString() });

/** Handlers keyed by operationId. */
export function createHandlers({ store, notificationClient, parsePagination, now = () => new Date() }) {
  // FamilyMember needs the member's name; a group has a handful of members.
  async function namesOf(groups) {
    const ids = [...new Set(groups.flatMap((group) => group.members.map((member) => member.userId)))];
    const users = await Promise.all(ids.map((id) => store.users.findById(id)));
    return new Map(ids.map((id, i) => [id, users[i]?.fullName ?? UNKNOWN_MEMBER_NAME]));
  }

  /** The FamilyGroup schema as `userId` sees it. */
  function toGroupResponse(group, userId, names, at) {
    const isOwner = group.ownerId === userId;
    return {
      id: group.id,
      name: group.name,
      ownerId: group.ownerId,
      myRole: group.members.find((member) => member.userId === userId).role,
      members: group.members.map(({ userId: memberId, role, joinedAt }) => ({
        userId: memberId,
        fullName: names.get(memberId),
        role,
        joinedAt: joinedAt.toISOString(),
      })),
      pendingInvites: isOwner ? group.invites.filter((invite) => isOpen(invite, at)).map(toInviteResponse) : [],
      createdAt: group.createdAt.toISOString(),
    };
  }

  // A group the requester belongs to; otherwise 404, so that the existence of
  // other people's groups is not revealed.
  async function memberGroupOf(groupId, userId) {
    const group = await store.familyGroups.findById(groupId);
    if (!group || !isMember(group, userId)) throw notFound('Aile grubu bulunamadı.');
    return group;
  }

  return {
    async createFamilyGroup(req, res) {
      const at = now();
      const { group, created } = await store.familyGroups.createForOwner({
        name: req.validated.body.name.trim(),
        ownerId: req.user.id,
        joinedAt: at,
      });
      if (!created) throw groupAlreadyExists(group.id);
      res.status(201).json(toGroupResponse(group, req.user.id, await namesOf([group]), at));
    },

    async getMyFamilyGroups(req, res) {
      const at = now();
      const groups = await store.familyGroups.listByMember(req.user.id);
      const names = await namesOf(groups);
      res.status(200).json({ items: groups.map((group) => toGroupResponse(group, req.user.id, names, at)) });
    },

    async inviteFamilyMember(req, res) {
      const at = now();
      const group = await memberGroupOf(req.validated.params.id, req.user.id);
      if (group.ownerId !== req.user.id) throw onlyOwnerInvites();

      const email = normalizeEmail(req.validated.body.email);
      const invitee = await store.users.findByEmail(email);
      if (invitee && isMember(group, invitee.id)) throw memberAlreadyExists();
      const pending = group.invites.find((invite) => invite.email === email && isOpen(invite, at));
      if (pending) throw invitePending(email, pending.expiresAt);

      const invite = {
        email,
        token: randomBytes(32).toString('hex'),
        role: 'guardian',
        expiresAt: new Date(at.getTime() + INVITE_TTL_MS),
      };
      // Conditional push: a second invite to the same e-mail racing this one
      // finds the first and gets the same 409.
      if (!(await store.familyGroups.addInvite(group.id, invite, at))) {
        const current = await store.familyGroups.findById(group.id);
        const open = current?.invites.find((i) => i.email === email && isOpen(i, at));
        throw invitePending(email, open?.expiresAt ?? invite.expiresAt);
      }

      try {
        await notificationClient.send(
          { eventType: 'FAMILY_INVITE', userId: req.user.id, payload: { groupId: group.id, email, token: invite.token } },
          { requestId: req.id },
        );
      } catch (err) {
        await store.familyGroups.removeInvite(group.id, invite.token, now());
        req.log.warn({ groupId: group.id, reason: err.message }, 'family invite rolled back: notification failed');
        throw notificationUnavailable();
      }

      req.log.info({ groupId: group.id }, 'family invite created');
      res.status(201).json(toInviteResponse(invite));
    },

    async acceptFamilyInvite(req, res) {
      const { token } = req.validated.params;
      const userId = req.user.id;

      // Why a token cannot be accepted, read from the current document. Used
      // before the update and again when the atomic update matched nothing
      // (another request won the race in between).
      async function refusal(at) {
        const group = await store.familyGroups.findByInviteToken(token);
        const invite = group?.invites.find((i) => i.token === token);
        if (!invite) return notFound('Davet bulunamadı ya da süresi dolmuş.');
        if (invite.acceptedAt !== null) return inviteAlreadyAccepted();
        if (invite.expiresAt <= at) return notFound('Davet bulunamadı ya da süresi dolmuş.');
        const user = await store.users.findById(userId);
        if (!user || user.email !== invite.email) return inviteEmailMismatch();
        if (isMember(group, userId)) return memberAlreadyExists();
        return null;
      }

      const at = now();
      const before = await refusal(at);
      if (before) throw before;

      const group = await store.familyGroups.acceptInvite({ token, userId, now: at });
      if (!group) throw (await refusal(at)) ?? inviteAlreadyAccepted();

      const member = group.members.find((m) => m.userId === userId);
      req.log.info({ groupId: group.id }, 'family invite accepted');
      res.status(200).json({
        groupId: group.id,
        groupName: group.name,
        role: member.role,
        joinedAt: member.joinedAt.toISOString(),
      });
    },

    async removeFamilyMember(req, res) {
      const { id, userId: targetId } = req.validated.params;
      const me = req.user.id;
      const group = await memberGroupOf(id, me);
      if (!isMember(group, targetId)) throw notFound('Üye bulunamadı.');
      if (targetId === group.ownerId) throw me === group.ownerId ? ownerCannotLeave() : cannotRemoveMember();
      if (me !== group.ownerId && targetId !== me) throw cannotRemoveMember();

      if (!(await store.familyGroups.removeMember(group.id, targetId, now()))) throw notFound('Üye bulunamadı.');
      req.log.info({ groupId: group.id, removedUserId: targetId }, 'family member removed');
      res.status(204).end();
    },

    async listFamilyAlerts(req, res) {
      const { page, limit } = parsePagination(req.query);
      const me = req.user.id;

      // protected member -> the earliest moment I joined a group as their guardian.
      const since = new Map();
      for (const group of await store.familyGroups.listByMember(me)) {
        const mine = group.members.find((member) => member.userId === me);
        if (mine?.role !== 'guardian') continue;
        for (const member of group.members) {
          if (member.role !== 'protected' || member.userId === me) continue;
          const known = since.get(member.userId);
          if (!known || mine.joinedAt < known) since.set(member.userId, mine.joinedAt);
        }
      }
      if (since.size === 0) {
        res.status(200).json({ items: [], page, limit, total: 0 });
        return;
      }

      const windows = [...since].map(([userId, joinedAt]) => ({ userId, since: joinedAt }));
      const { items, total } = await store.messages.listHighRisk(windows, { page, limit });

      const ids = [...new Set(items.map((message) => message.userId))];
      const users = new Map();
      await Promise.all(ids.map(async (id) => users.set(id, await store.users.findById(id))));

      res.status(200).json({
        items: items.map((message) => {
          const owner = users.get(message.userId);
          return {
            messageId: message.id,
            protectedUser: { userId: message.userId, fullName: owner?.fullName ?? UNKNOWN_MEMBER_NAME },
            riskScore: message.analysis.riskScore,
            riskLevel: message.analysis.riskLevel,
            label: message.analysis.label,
            messageText: owner?.preferences?.shareMessageText === true ? message.text : null,
            createdAt: message.createdAt.toISOString(),
          };
        }),
        page,
        limit,
        total,
      });
    },
  };
}
