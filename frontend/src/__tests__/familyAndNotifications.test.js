import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import router from '@/router/index.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { familyHandlers } from '@/mocks/handlers/family.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { mockState } from '@/mocks/state.js'
import { makeMockAccessToken } from '@/mocks/fixtures/users.js'
import { useAuthStore } from '@/stores/auth.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import FamilyInviteView from '@/views/FamilyInviteView.vue'

const server = setupServer(
  ...authHandlers,
  ...familyHandlers,
  ...messageHandlers,
  ...notificationHandlers
)

const originalAdapter = api.defaults.adapter

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  localStorage.clear()
  server.resetHandlers()
})

afterAll(() => {
  api.defaults.adapter = originalAdapter
  server.close()
})

describe('K5-07 FamilyInviteView error handling, MSW alert/notification flow, and polling', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    mockState.currentUserId = mockState.users[0].id
  })

  async function mountInviteForToken(token) {
    const authStore = useAuthStore()
    authStore.user = mockState.users[0]
    authStore.initialized = true
    authStore.setTokens(makeMockAccessToken(mockState.users[0]), 'refresh-ayse')

    await router.push(`/family/invites/${token}`)
    await router.isReady()
    return mount(FamilyInviteView, {
      global: { plugins: [vuetify, router] },
    })
  }

  async function clickAccept(wrapper) {
    const btn = wrapper.findAll('button').find((b) => b.text().includes('Daveti kabul et'))
    expect(btn).toBeTruthy()
    await btn.trigger('click')
    await new Promise((r) => setTimeout(r, 40))
  }

  it('shows clear Turkish error messages for expired, invalid, used, and email-mismatched invite tokens', async () => {
    const expiredWrapper = await mountInviteForToken('demo-invite-token-expired')
    await clickAccept(expiredWrapper)
    expect(expiredWrapper.text()).toContain('Davet bağlantısı geçersiz ya da süresi dolmuş')
    expiredWrapper.unmount()

    const missingWrapper = await mountInviteForToken('olmayan-token-123')
    await clickAccept(missingWrapper)
    expect(missingWrapper.text()).toContain('Davet bağlantısı geçersiz ya da süresi dolmuş')
    missingWrapper.unmount()

    const usedWrapper = await mountInviteForToken('demo-invite-token-used')
    await clickAccept(usedWrapper)
    expect(usedWrapper.text()).toContain('Bu davet bağlantısı daha önce kullanılmış.')
    expect(usedWrapper.text()).toContain('Ailem Paneline Git')
    usedWrapper.unmount()

    const mismatchWrapper = await mountInviteForToken('demo-invite-token-zeynep-01')
    await clickAccept(mismatchWrapper)
    expect(mismatchWrapper.text()).toContain('Bu davet başka bir e-posta adresine gönderilmiş.')
    expect(mismatchWrapper.text()).toContain('Doğru Hesapla Giriş Yap')
    mismatchWrapper.unmount()
  })

  it(
    'creates HIGH_RISK_DETECTED notification and familyAlert on high-risk analyze and respects shareMessageText',
    { timeout: 10000 },
    async () => {
      const ayse = mockState.users[0]
      const mehmet = mockState.users[1]
      const prevNotifCount = mockState.notifications.length
      const prevAlertCount = mockState.familyAlerts.length

      ayse.preferences.shareMessageText = false
      mockState.currentUserId = ayse.id
      const sampleText = 'Savcılık acil https://kargo-takip.example/odeme şifrenizi girin.'
      const analyzeRes = await api.post('/messages/analyze', {
        text: sampleText,
        channel: 'sms',
      })
      expect(analyzeRes.data.familyNotified).toBe(true)
      expect(mockState.notifications.length).toBe(prevNotifCount + 1)
      expect(mockState.familyAlerts.length).toBe(prevAlertCount + 1)
      expect(mockState.notifications[0].eventType).toBe('HIGH_RISK_DETECTED')

      const authStore = useAuthStore()
      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const hiddenRes = await api.get('/family-alerts')
      const createdHidden = hiddenRes.data.items.find((a) => a.messageId === analyzeRes.data.id)
      expect(createdHidden.messageText).toBeNull()

      authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')
      await api.put('/users/me/notification-preferences', {
        email: true,
        inApp: true,
        shareMessageText: true,
      })

      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const sharedRes = await api.get('/family-alerts')
      const createdShared = sharedRes.data.items.find((a) => a.messageId === analyzeRes.data.id)
      expect(createdShared.messageText).toBe(sampleText)
    }
  )

  it('increments unreadCount when polling receives a new notification via MSW scenario', async () => {
    const authStore = useAuthStore()
    authStore.user = mockState.users[0]
    authStore.setTokens(makeMockAccessToken(mockState.users[0]), 'refresh-ayse')

    const notificationsStore = useNotificationsStore()
    await notificationsStore.fetchList(1)
    const beforeUnread = notificationsStore.unreadCount

    notificationsStore.startPolling()
    await new Promise((r) => setTimeout(r, 40))

    localStorage.setItem('x-mock-scenario', 'new_notification')
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 40))

    expect(notificationsStore.unreadCount).toBe(beforeUnread + 1)
    expect(localStorage.getItem('x-mock-scenario')).toBeNull()
    notificationsStore.stopPolling()
  })
})
