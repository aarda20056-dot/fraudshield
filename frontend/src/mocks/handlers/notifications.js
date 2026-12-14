import { http, HttpResponse } from 'msw'
import { mockState, getCurrentMockUser, nextObjectId } from '../state.js'
import { errorJson, getMockScenario, maybeApplyScenario, paginate } from './scenarios.js'

let notifPollSeq = 1000

const NOTIFICATION_502 = {
  unavailable502Code: 'NOTIFICATION_SERVICE_UNAVAILABLE',
  unavailable502Message: 'Bildirim servisine şu an ulaşılamıyor.',
  unavailable502Details: null,
}

function isNotificationOwnedByUser(item, user) {
  if (item.userId === user.id) return true
  return (
    item.userId === null &&
    item.eventType === 'FAMILY_INVITE' &&
    item.payload?.email?.toLowerCase() === user.email?.toLowerCase()
  )
}

function toPublicNotification(item) {
  return {
    id: item.id,
    eventType: item.eventType,
    title: item.title,
    body: item.body,
    payload: item.payload,
    readAt: item.readAt,
    createdAt: item.createdAt,
  }
}

export const notificationHandlers = [
  http.get('*/api/v1/notifications', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)

    if (getMockScenario(request) === 'new_notification') {
      const id = nextObjectId(notifPollSeq++)
      mockState.notifications.unshift({
        id,
        userId: user.id,
        eventType: 'HIGH_RISK_DETECTED',
        title: 'Yeni yüksek riskli mesaj uyarısı',
        body: 'Yoklama testi için yeni bildirim üretildi.',
        payload: { messageId: id, riskScore: 86, riskLevel: 'high', label: 'fraud' },
        readAt: null,
        createdAt: new Date().toISOString(),
      })
      if (
        !request.headers.get('x-mock-scenario') &&
        typeof window !== 'undefined' &&
        window.localStorage
      ) {
        window.localStorage.removeItem('x-mock-scenario')
      }
    }

    const url = new URL(request.url)
    const userItems = mockState.notifications
      .filter((n) => isNotificationOwnedByUser(n, user))
      .map(toPublicNotification)
    return HttpResponse.json(paginate(userItems, url))
  }),

  http.patch('*/api/v1/notifications/:id/read', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request, NOTIFICATION_502)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const item = mockState.notifications.find(
      (n) => n.id === params.id && isNotificationOwnedByUser(n, user)
    )
    if (!item) {
      return errorJson(404, 'NOT_FOUND', 'Bildirim bulunamadı.')
    }
    if (!item.readAt) {
      item.readAt = new Date().toISOString()
    }
    return HttpResponse.json({ id: item.id, readAt: item.readAt })
  }),

  http.post('*/api/v1/notifications/read-all', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, NOTIFICATION_502)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    const now = new Date().toISOString()
    let updatedCount = 0
    for (const item of mockState.notifications) {
      if (isNotificationOwnedByUser(item, user) && !item.readAt) {
        item.readAt = now
        updatedCount++
      }
    }
    return HttpResponse.json({ updatedCount })
  }),

  http.get('*/api/v1/users/me/notification-preferences', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const user = getCurrentMockUser(request)
    return HttpResponse.json({
      email: user.preferences.notifications.email,
      inApp: user.preferences.notifications.inApp,
      shareMessageText: user.preferences.shareMessageText,
    })
  }),

  http.put('*/api/v1/users/me/notification-preferences', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    if (
      typeof body.email !== 'boolean' ||
      typeof body.inApp !== 'boolean' ||
      typeof body.shareMessageText !== 'boolean'
    ) {
      return errorJson(400, 'VALIDATION_ERROR', 'Tercih alanları boolean olmalıdır.')
    }

    const user = getCurrentMockUser(request)
    user.preferences.notifications.email = body.email
    user.preferences.notifications.inApp = body.inApp
    user.preferences.shareMessageText = body.shareMessageText

    return HttpResponse.json({
      email: body.email,
      inApp: body.inApp,
      shareMessageText: body.shareMessageText,
    })
  }),
]
