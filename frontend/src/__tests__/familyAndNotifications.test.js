import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import router from '@/router/index.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { familyHandlers } from '@/mocks/handlers/family.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { mockState, resetMockState } from '@/mocks/state.js'
import { makeMockAccessToken } from '@/mocks/fixtures/users.js'
import { useAuthStore } from '@/stores/auth.js'
import { useFamilyStore } from '@/stores/family.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import FamilyInviteView from '@/views/FamilyInviteView.vue'
import NotificationsView from '@/views/NotificationsView.vue'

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

describe('K5-07 FamilyInviteView error handling, MSW alert/notification flow, and polling', () => {
  const vuetify = createTestVuetify()
  const mountedWrappers = []

  beforeEach(() => {
    resetMockState()
    setActivePinia(createPinia())
    localStorage.clear()
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop().unmount()
    }
    useNotificationsStore().stopPolling()
    resetMockState()
    localStorage.clear()
    server.resetHandlers()
  })

  afterAll(() => {
    api.defaults.adapter = originalAdapter
    server.close()
  })

  async function mountInviteForToken(token) {
    const authStore = useAuthStore()
    authStore.user = mockState.users[0]
    authStore.initialized = true
    authStore.setTokens(makeMockAccessToken(mockState.users[0]), 'refresh-ayse')

    await router.push(`/family/invites/${token}`)
    await router.isReady()
    const wrapper = mount(FamilyInviteView, {
      global: { plugins: [vuetify, router] },
    })
    mountedWrappers.push(wrapper)
    return wrapper
  }

  async function clickAccept(wrapper) {
    const btn = wrapper.findAll('button').find((b) => b.text().includes('Daveti kabul et'))
    expect(btn).toBeTruthy()
    await btn.trigger('click')
    await flushPromises()
  }

  it('shows clear error messages and logs out before redirecting to /login?redirect on email mismatch', async () => {
    const expiredWrapper = await mountInviteForToken('demo-invite-token-expired')
    await clickAccept(expiredWrapper)
    expect(expiredWrapper.text()).toContain('Davet bağlantısı geçersiz ya da süresi dolmuş')

    const missingWrapper = await mountInviteForToken('olmayan-token-123')
    await clickAccept(missingWrapper)
    expect(missingWrapper.text()).toContain('Davet bağlantısı geçersiz ya da süresi dolmuş')

    const usedWrapper = await mountInviteForToken('demo-invite-token-used')
    await clickAccept(usedWrapper)
    expect(usedWrapper.text()).toContain('Bu davet bağlantısı daha önce kullanılmış.')
    expect(usedWrapper.text()).toContain('Ailem Paneline Git')

    const futureToken = 'future-invite-token-zeynep'
    mockState.familyGroups[0].invites.push({
      email: 'zeynep.demo@example.com',
      token: futureToken,
      role: 'guardian',
      expiresAt: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      acceptedAt: null,
    })

    const mismatchWrapper = await mountInviteForToken(futureToken)
    const familyStore = useFamilyStore()
    const notificationsStore = useNotificationsStore()
    familyStore.groups = [{ id: 'g-stale', name: 'Eski Grup', members: [] }]
    notificationsStore.items = [{ id: 'n-stale', readAt: null }]

    await clickAccept(mismatchWrapper)
    expect(mismatchWrapper.text()).toContain('Bu davet başka bir e-posta adresine gönderilmiş.')

    const switchBtn = mismatchWrapper.find('[data-testid="invite-switch-account-btn"]')
    expect(switchBtn.exists()).toBe(true)
    await switchBtn.trigger('click')

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/login')
    })
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(familyStore.groups).toEqual([])
    expect(notificationsStore.items).toEqual([])
    expect(router.currentRoute.value.query.redirect).toBe(`/family/invites/${futureToken}`)
  })

  it('creates FAMILY_INVITE notification only for invitee on invite create and none on accept', async () => {
    const ayse = mockState.users[0]
    const invitee = {
      id: '6650a0000000000000000099',
      email: 'yeni.koruyucu@example.com',
      fullName: 'Yeni Koruyucu',
      role: 'user',
      preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
    }
    mockState.users.push(invitee)

    const authStore = useAuthStore()
    authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')

    const ayseBefore = await api.get('/notifications')
    await api.post(`/family-groups/${mockState.familyGroups[0].id}/invites`, {
      email: invitee.email,
    })

    const ayseAfter = await api.get('/notifications')
    expect(ayseAfter.data.items).toHaveLength(ayseBefore.data.items.length)

    authStore.setTokens(makeMockAccessToken(invitee), 'refresh-invitee')
    const inviteeNotifs = await api.get('/notifications')
    expect(inviteeNotifs.data.items).toHaveLength(1)
    expect(inviteeNotifs.data.items[0].eventType).toBe('FAMILY_INVITE')
    expect(inviteeNotifs.data.items[0].title).toBe(`${ayse.fullName} sizi aile grubuna davet etti`)
    expect(inviteeNotifs.data.items[0].payload).toMatchObject({
      groupId: mockState.familyGroups[0].id,
      email: invitee.email,
    })
    expect(inviteeNotifs.data.items[0].payload.token).toBeTruthy()

    const totalBeforeAccept = mockState.notifications.length
    const acceptRes = await api.post(
      `/family-invites/${inviteeNotifs.data.items[0].payload.token}/accept`
    )
    expect(acceptRes.status).toBe(200)
    expect(mockState.notifications).toHaveLength(totalBeforeAccept)
  })

  it(
    'scopes HIGH_RISK_DETECTED notifications & family-alerts to protected guardians and skips when none exist',
    { timeout: 10000 },
    async () => {
      const ayse = mockState.users[0]
      const mehmet = mockState.users[1]
      const admin = mockState.users[2]
      const unrelatedGuardian = {
        id: '6650a0000000000000000088',
        email: 'baska.koruyucu@example.com',
        fullName: 'Başka Koruyucu',
        role: 'user',
        preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
      }
      mockState.users.push(unrelatedGuardian)
      mockState.familyGroups.push({
        id: '6650a0000000000000000022',
        name: 'Başka Aile',
        ownerId: admin.id,
        members: [
          {
            userId: admin.id,
            fullName: admin.fullName,
            role: 'protected',
            joinedAt: '2026-12-02T10:00:00Z',
          },
          {
            userId: unrelatedGuardian.id,
            fullName: unrelatedGuardian.fullName,
            role: 'guardian',
            joinedAt: '2026-12-02T10:05:00Z',
          },
        ],
        invites: [],
        createdAt: '2026-12-02T10:00:00Z',
      })

      const authStore = useAuthStore()
      authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')
      const ayseNotifBefore = (await api.get('/notifications')).data.total

      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const mehmetNotifBefore = (await api.get('/notifications')).data.total

      authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')
      const sampleText = 'Savcılık acil https://kargo-takip.example/odeme şifrenizi girin.'
      const analyzeRes = await api.post('/messages/analyze', {
        text: sampleText,
        channel: 'sms',
      })
      expect(analyzeRes.data.familyNotified).toBe(true)

      expect((await api.get('/notifications')).data.total).toBe(ayseNotifBefore)

      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const mehmetNotifs = await api.get('/notifications')
      expect(mehmetNotifs.data.total).toBe(mehmetNotifBefore + 1)
      expect(mehmetNotifs.data.items[0].eventType).toBe('HIGH_RISK_DETECTED')
      expect(mehmetNotifs.data.items[0].payload.messageId).toBe(analyzeRes.data.id)

      const hiddenRes = await api.get('/family-alerts')
      expect(hiddenRes.data.items.find((a) => a.messageId === analyzeRes.data.id).messageText).toBe(
        null
      )

      authStore.setTokens(makeMockAccessToken(unrelatedGuardian), 'refresh-other')
      const otherAlerts = await api.get('/family-alerts')
      expect(otherAlerts.data.items.some((a) => a.messageId === analyzeRes.data.id)).toBe(false)

      authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')
      await api.put('/users/me/notification-preferences', {
        email: true,
        inApp: true,
        shareMessageText: true,
      })

      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const sharedRes = await api.get('/family-alerts')
      expect(sharedRes.data.items.find((a) => a.messageId === analyzeRes.data.id).messageText).toBe(
        sampleText
      )

      const noGuardianAnalyze = await api.post('/messages/analyze', {
        text: 'Savcılık şifrenizi acil girin!',
        channel: 'sms',
      })
      expect(noGuardianAnalyze.data.familyNotified).toBe(false)
      expect(noGuardianAnalyze.data.steps.some((s) => s.name === 'notify')).toBe(false)
    }
  )

  it(
    'skips in-app FAMILY_INVITE for unregistered invitee, writes familyAlerts even when channels are off (§9.3), and filters alerts by joinedAt',
    { timeout: 10000 },
    async () => {
      const ayse = mockState.users[0]
      const mehmet = mockState.users[1]
      const authStore = useAuthStore()

      const notifCountBefore = mockState.notifications.length
      authStore.setTokens(makeMockAccessToken(ayse), 'refresh-ayse')
      await api.post(`/family-groups/${mockState.familyGroups[0].id}/invites`, {
        email: 'kayitsiz.kisi@example.com',
      })
      expect(mockState.notifications).toHaveLength(notifCountBefore)

      mehmet.preferences.notifications = { email: false, inApp: false }
      const mehmetNotifsBefore = mockState.notifications.length
      const highRiskRes = await api.post('/messages/analyze', {
        text: 'Savcılık acil https://kargo-takip.example/odeme şifrenizi girin.',
        channel: 'sms',
      })
      expect(highRiskRes.data.familyNotified).toBe(false)
      expect(mockState.notifications).toHaveLength(mehmetNotifsBefore)

      authStore.setTokens(makeMockAccessToken(mehmet), 'refresh-mehmet')
      const mehmetAlerts = await api.get('/family-alerts')
      expect(mehmetAlerts.data.items.some((a) => a.messageId === highRiskRes.data.id)).toBe(true)

      const lateGuardian = {
        id: '6650a0000000000000000077',
        email: 'gec.koruyucu@example.com',
        fullName: 'Geç Koruyucu',
        role: 'user',
        preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
      }
      mockState.users.push(lateGuardian)
      mockState.familyGroups[0].members.push({
        userId: lateGuardian.id,
        fullName: lateGuardian.fullName,
        role: 'guardian',
        joinedAt: new Date(Date.now() + 60000).toISOString(),
      })

      authStore.setTokens(makeMockAccessToken(lateGuardian), 'refresh-late')
      const lateAlerts = await api.get('/family-alerts')
      expect(lateAlerts.data.items).toHaveLength(0)

      mockState.familyGroups[0].members.at(-1).joinedAt = '2026-12-09T09:15:01Z'
      const exactBoundaryAlerts = await api.get('/family-alerts')
      expect(
        exactBoundaryAlerts.data.items.some((a) => a.messageId === '6650a0000000000000000051')
      ).toBe(false)
      expect(
        exactBoundaryAlerts.data.items.some((a) => a.messageId === '6650a0000000000000000053')
      ).toBe(false)
      expect(exactBoundaryAlerts.data.items.some((a) => a.messageId === highRiskRes.data.id)).toBe(
        true
      )

      mockState.familyGroups[0].members.at(-1).joinedAt = '2026-12-09T09:15:00.999Z'
      const adjustedAlerts = await api.get('/family-alerts')
      expect(
        adjustedAlerts.data.items.some((a) => a.messageId === '6650a0000000000000000051')
      ).toBe(true)
      expect(
        adjustedAlerts.data.items.some((a) => a.messageId === '6650a0000000000000000053')
      ).toBe(false)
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
    await flushPromises()

    localStorage.setItem('x-mock-scenario', 'new_notification')
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => {
      expect(notificationsStore.unreadCount).toBe(beforeUnread + 1)
    })
    expect(localStorage.getItem('x-mock-scenario')).toBeNull()
  })

  it('renders wrapping classes and keeps action buttons for long FAMILY_INVITE links (#239)', async () => {
    const authStore = useAuthStore()
    authStore.user = mockState.users[0]
    authStore.initialized = true
    authStore.setTokens(makeMockAccessToken(mockState.users[0]), 'refresh-ayse')

    const longToken = 'a'.repeat(64)
    const invitePath = `/family/invites/${longToken}`
    mockState.notifications.unshift({
      id: '6650a0000000000000000999',
      userId: mockState.users[0].id,
      eventType: 'FAMILY_INVITE',
      title: 'Korunan Deneme sizi aile grubuna davet etti',
      body: `Aile grubuna katılmak için bağlantıyı açın: http://localhost:5173${invitePath}`,
      payload: {
        groupId: mockState.familyGroups[0].id,
        email: mockState.users[0].email,
        token: longToken,
      },
      readAt: null,
      createdAt: new Date().toISOString(),
    })

    const wrapper = mount(NotificationsView, {
      global: { plugins: [vuetify, router] },
    })
    mountedWrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('.notification-main').exists()).toBe(true)
    })
    expect(wrapper.find('.notification-copy').exists()).toBe(true)
    expect(wrapper.find('.notification-body').exists()).toBe(true)
    expect(wrapper.find('.notification-actions').exists()).toBe(true)
    expect(wrapper.find('.notification-body').text()).toContain(invitePath)

    const actionsText = wrapper.find('.notification-actions').text()
    expect(actionsText).toContain('İncele')
    expect(actionsText).toContain('Okundu işaretle')
  })
})
