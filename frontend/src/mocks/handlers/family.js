import { http, HttpResponse } from 'msw'
import { mockState, getCurrentMockUser, nextObjectId } from '../state.js'
import { errorJson, maybeApplyScenario, paginate } from './scenarios.js'

let groupSeq = 600
let familyNotifSeq = 800

function pushFamilyNotification({ userId, title, body, payload }) {
  mockState.notifications.unshift({
    id: nextObjectId(familyNotifSeq++),
    userId,
    eventType: 'FAMILY_INVITE',
    title,
    body,
    payload,
    readAt: null,
    createdAt: new Date().toISOString(),
  })
}

const NOTIFICATION_502 = {
  unavailable502Code: 'NOTIFICATION_SERVICE_UNAVAILABLE',
  unavailable502Message: 'Bildirim servisine şu an ulaşılamıyor.',
  unavailable502Details: null,
}

function toFamilyGroupView(group, currentUser) {
  const myMember = group.members.find((m) => m.userId === currentUser.id)
  const isOwner = group.ownerId === currentUser.id
  return {
    id: group.id,
    name: group.name,
    ownerId: group.ownerId,
    myRole: myMember?.role || 'protected',
    members: group.members,
    pendingInvites: isOwner
      ? group.invites
          .filter((inv) => !inv.acceptedAt && new Date(inv.expiresAt) > new Date())
          .map(({ email, role, expiresAt }) => ({ email, role, expiresAt }))
      : [],
    createdAt: group.createdAt,
  }
}

export const familyHandlers = [
  http.post('*/api/v1/family-groups', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const body = await request.json()
    if (!body.name || body.name.trim().length < 2) {
      return errorJson(400, 'VALIDATION_ERROR', 'Grup adı en az 2 karakter olmalıdır.')
    }
    if (mockState.familyGroups.some((g) => g.ownerId === user.id)) {
      return errorJson(409, 'FAMILY_GROUP_ALREADY_EXISTS', 'Zaten kurduğunuz bir aile grubu var.')
    }

    const now = new Date().toISOString()
    const created = {
      id: nextObjectId(groupSeq++),
      name: body.name.trim(),
      ownerId: user.id,
      members: [
        {
          userId: user.id,
          fullName: user.fullName,
          role: 'protected',
          joinedAt: now,
        },
      ],
      invites: [],
      createdAt: now,
    }
    mockState.familyGroups.push(created)
    return HttpResponse.json(toFamilyGroupView(created, user), { status: 201 })
  }),

  http.get('*/api/v1/family-groups/mine', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const groups = mockState.familyGroups
      .filter((g) => g.members.some((m) => m.userId === user.id))
      .map((g) => toFamilyGroupView(g, user))

    return HttpResponse.json({ items: groups })
  }),

  http.post('*/api/v1/family-groups/:id/invites', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request, NOTIFICATION_502)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const group = mockState.familyGroups.find((g) => g.id === params.id)
    if (!group || !group.members.some((m) => m.userId === user.id)) {
      return errorJson(404, 'NOT_FOUND', 'Aile grubu bulunamadı.')
    }
    if (group.ownerId !== user.id) {
      return errorJson(403, 'FORBIDDEN', 'Yalnızca grup kurucusu davet gönderebilir.')
    }

    const body = await request.json()
    const email = (body.email || '').trim().toLowerCase()
    if (!email?.includes('@')) {
      return errorJson(400, 'VALIDATION_ERROR', 'Geçerli bir e-posta adresi girin.')
    }
    if (
      group.invites.some(
        (i) =>
          i.email.toLowerCase() === email && !i.acceptedAt && new Date(i.expiresAt) > new Date()
      )
    ) {
      return errorJson(
        409,
        'FAMILY_INVITE_ALREADY_PENDING',
        'Bu e-posta adresine bekleyen bir davet zaten var.'
      )
    }

    const invitedUser = mockState.users.find((u) => u.email.toLowerCase() === email)
    if (invitedUser && group.members.some((m) => m.userId === invitedUser.id)) {
      return errorJson(409, 'FAMILY_MEMBER_ALREADY_EXISTS', 'Bu kişi zaten grubun üyesi.')
    }

    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString()
    const token = `mock-invite-${Date.now()}`
    group.invites.push({
      email,
      token,
      role: 'guardian',
      expiresAt,
      acceptedAt: null,
    })

    if (invitedUser && invitedUser.preferences?.notifications?.inApp !== false) {
      pushFamilyNotification({
        userId: invitedUser.id,
        title: `${user.fullName} sizi aile grubuna davet etti`,
        body: `${group.name} aile grubuna koruyucu olarak davet edildiniz.`,
        payload: { groupId: group.id, email, token },
      })
    }

    return HttpResponse.json({ email, role: 'guardian', expiresAt }, { status: 201 })
  }),

  http.post('*/api/v1/family-invites/:token/accept', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    for (const group of mockState.familyGroups) {
      const invite = group.invites.find((i) => i.token === params.token)
      if (!invite) continue

      if (invite.acceptedAt) {
        return errorJson(409, 'FAMILY_INVITE_ALREADY_ACCEPTED', 'Bu davet daha önce kullanılmış.')
      }
      if (new Date(invite.expiresAt) <= new Date()) {
        return errorJson(404, 'NOT_FOUND', 'Davet bağlantısının süresi dolmuş.')
      }
      if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
        return errorJson(
          403,
          'FAMILY_INVITE_EMAIL_MISMATCH',
          'Bu davet başka bir e-posta adresine gönderilmiş.'
        )
      }

      const now = new Date().toISOString()
      invite.acceptedAt = now
      if (!group.members.some((m) => m.userId === user.id)) {
        group.members.push({
          userId: user.id,
          fullName: user.fullName,
          role: 'guardian',
          joinedAt: now,
        })
      }
      return HttpResponse.json({
        groupId: group.id,
        groupName: group.name,
        role: 'guardian',
        joinedAt: now,
      })
    }

    return errorJson(404, 'NOT_FOUND', 'Davet bağlantısı geçersiz veya bulunamadı.')
  }),

  http.delete('*/api/v1/family-groups/:id/members/:userId', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const group = mockState.familyGroups.find((g) => g.id === params.id)
    if (!group || !group.members.some((m) => m.userId === user.id)) {
      return errorJson(404, 'NOT_FOUND', 'Aile grubu bulunamadı.')
    }
    if (group.ownerId !== user.id && params.userId !== user.id) {
      return errorJson(403, 'FORBIDDEN', 'Bu üyeyi çıkarmaya yetkiniz yok.')
    }
    if (params.userId === group.ownerId) {
      return errorJson(409, 'FAMILY_OWNER_CANNOT_LEAVE', 'Grubu kuran kişi gruptan çıkamaz.')
    }

    const idx = group.members.findIndex((m) => m.userId === params.userId)
    if (idx === -1) {
      return errorJson(404, 'NOT_FOUND', 'Üye bulunamadı.')
    }
    group.members.splice(idx, 1)
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('*/api/v1/family-alerts', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const protectedJoinedSince = new Map()
    for (const group of mockState.familyGroups) {
      const guardianMember = group.members.find(
        (m) => m.userId === user.id && m.role === 'guardian'
      )
      if (!guardianMember) continue
      const joinedMs = new Date(guardianMember.joinedAt).getTime()
      for (const m of group.members) {
        if (m.role !== 'protected') continue
        const prev = protectedJoinedSince.get(m.userId)
        if (prev === undefined || joinedMs < prev) {
          protectedJoinedSince.set(m.userId, joinedMs)
        }
      }
    }
    if (protectedJoinedSince.size === 0) {
      return HttpResponse.json({ items: [], page: 1, limit: 20, total: 0 })
    }

    const url = new URL(request.url)
    const hydrated = mockState.familyAlerts
      .filter((alert) => {
        const joinedMs = protectedJoinedSince.get(alert.protectedUser.userId)
        return joinedMs !== undefined && new Date(alert.createdAt).getTime() >= joinedMs
      })
      .map((alert) => {
        const protectedOwner = mockState.users.find((u) => u.id === alert.protectedUser.userId)
        const originalMsg = mockState.messages.find((m) => m.id === alert.messageId)
        return {
          ...alert,
          messageText: protectedOwner?.preferences?.shareMessageText
            ? originalMsg?.text || null
            : null,
        }
      })
    return HttpResponse.json(paginate(hydrated, url))
  }),
]
