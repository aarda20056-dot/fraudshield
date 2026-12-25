import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import router from '@/router/index.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { educationHandlers } from '@/mocks/handlers/education.js'
import { healthHandlers } from '@/mocks/handlers/health.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { statsHandlers } from '@/mocks/handlers/stats.js'
import { useAuthStore } from '@/stores/auth.js'
import { useAnalysisStore } from '@/stores/analysis.js'
import { useHistoryStore } from '@/stores/history.js'
import { useComplaintsStore } from '@/stores/complaints.js'
import { useFamilyStore } from '@/stores/family.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import { useSettingsStore } from '@/stores/settings.js'
import { useAdminStore } from '@/stores/admin.js'
import { useStatsStore } from '@/stores/stats.js'
import AppLayout from '@/components/AppLayout.vue'
import ResultCard from '@/components/ResultCard.vue'
import AnalyzeView from '@/views/AnalyzeView.vue'
import tr from '@/locales/tr.js'

const server = setupServer(
  ...authHandlers,
  ...educationHandlers,
  ...healthHandlers,
  ...messageHandlers,
  ...notificationHandlers,
  ...statsHandlers
)

function createDeferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const originalAdapter = api.defaults.adapter

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  server.resetHandlers()
})

afterAll(() => {
  api.defaults.adapter = originalAdapter
  server.close()
})

describe('K5-05 ResultCard feedback errors, medium risk band, and logout reset', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('keeps feedback dialog open with visible ErrorBox on 409 error without unhandled rejection', async () => {
    const feedbackErr = {
      status: 409,
      code: 'FEEDBACK_ALREADY_REVIEWED',
      message: 'Bu geri bildirim yönetici tarafından zaten incelenmiş.',
      requestId: 'req-fb-409',
    }
    const failingSubmit = async () => {
      await wrapper.setProps({ feedbackError: feedbackErr })
      throw feedbackErr
    }

    const wrapper = mount(ResultCard, {
      attachTo: document.body,
      global: { plugins: [vuetify, router] },
      props: {
        result: {
          id: '6650a0000000000000000051',
          label: 'fraud',
          riskScore: 92,
          riskLevel: 'high',
          triggers: [],
          links: [],
          recommendations: [],
          familyNotified: false,
        },
        messageText: 'Örnek mesaj',
        feedbackError: null,
        onSubmitFeedback: failingSubmit,
      },
    })

    const buttons = wrapper.findAll('button')
    const correctBtn = buttons.find((b) => b.text().includes('Sonuç doğru'))
    const wrongBtn = buttons.find((b) => b.text().includes('Bu sonuç yanlış'))

    await correctBtn.trigger('click')
    await nextTick()
    expect(wrapper.find('[role="alert"]').text()).toContain(feedbackErr.message)

    await wrapper.setProps({ feedbackError: null })
    await wrongBtn.trigger('click')
    await nextTick()

    const sendBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent.includes('Gönder')
    )
    expect(sendBtn).toBeTruthy()
    sendBtn.click()
    await new Promise((r) => setTimeout(r, 20))
    await nextTick()

    const dialogCard = document.body.querySelector('.v-overlay-container .v-card')
    expect(dialogCard).toBeTruthy()
    expect(dialogCard.textContent).toContain(feedbackErr.message)
    expect(wrapper.find('.v-alert').exists()).toBe(false)

    wrapper.unmount()
  })

  it(
    'produces low, medium, and high risk bands in MSW POST /messages/analyze',
    { timeout: 10000 },
    async () => {
      const normalRes = await api.post('/messages/analyze', {
        text: 'Yarın saat 14:00 toplantıyı unutmayın.',
        channel: 'sms',
      })
      expect(normalRes.data.riskLevel).toBe('low')
      expect(normalRes.data.riskScore).toBeLessThan(40)

      const mediumRes = await api.post('/messages/analyze', {
        text: 'Kargo teslimatınız bekliyor, lütfen adresi teyit edin.',
        channel: 'sms',
      })
      expect(mediumRes.data.riskLevel).toBe('medium')
      expect(mediumRes.data.riskScore).toBeGreaterThanOrEqual(40)
      expect(mediumRes.data.riskScore).toBeLessThan(70)

      const highRes = await api.post('/messages/analyze', {
        text: 'Savcılık dosyanız için https://kargo-takip.example/odeme şifrenizi girin.',
        channel: 'sms',
      })
      expect(highRes.data.riskLevel).toBe('high')
      expect(highRes.data.riskScore).toBeGreaterThanOrEqual(70)
    }
  )

  it('clears all user-scoped Pinia stores on AppLayout logout before redirecting to /login', async () => {
    const authStore = useAuthStore()
    authStore.setTokens('access-1', 'refresh-1')
    authStore.user = { id: 'u1', email: 'ayse.demo@example.com', fullName: 'Ayşe', role: 'user' }

    const analysisStore = useAnalysisStore()
    analysisStore.result = { id: 'm1', label: 'fraud', riskScore: 90, riskLevel: 'high' }
    analysisStore.analyzedText = 'Gizli mesaj'

    const historyStore = useHistoryStore()
    historyStore.items = [{ id: 'm1' }]
    historyStore.total = 1

    const complaintsStore = useComplaintsStore()
    complaintsStore.items = [{ id: 'c1' }]
    complaintsStore.total = 1

    const familyStore = useFamilyStore()
    familyStore.groups = [{ id: 'g1', name: 'Demir Ailesi', members: [] }]
    familyStore.alerts = [{ messageId: 'm1' }]

    const notificationsStore = useNotificationsStore()
    notificationsStore.items = [{ id: 'n1', readAt: null }]
    notificationsStore.bellItems = [{ id: 'n1', readAt: null }]

    const settingsStore = useSettingsStore()
    settingsStore.preferencesLoaded = true
    settingsStore.preferences.shareMessageText = true
    settingsStore.devices = [{ id: 'd1' }]

    const adminStore = useAdminStore()
    adminStore.feedbackItems = [{ id: 'f1' }]
    adminStore.feedbackTotal = 1

    const statsStore = useStatsStore()
    statsStore.summary.data = { total: 42 }

    await router.push('/analyze')
    await router.isReady()

    const wrapper = mount(AppLayout, {
      global: { plugins: [vuetify, router] },
    })

    const logoutBtn = wrapper.find('button[aria-label="Çıkış"]')
    expect(logoutBtn.exists()).toBe(true)
    await logoutBtn.trigger('click')
    await new Promise((r) => setTimeout(r, 40))

    expect(authStore.user).toBeNull()
    expect(analysisStore.result).toBeNull()
    expect(analysisStore.analyzedText).toBe('')
    expect(historyStore.items).toEqual([])
    expect(complaintsStore.items).toEqual([])
    expect(familyStore.groups).toEqual([])
    expect(familyStore.alerts).toEqual([])
    expect(notificationsStore.items).toEqual([])
    expect(settingsStore.preferencesLoaded).toBe(false)
    expect(settingsStore.devices).toEqual([])
    expect(adminStore.feedbackItems).toEqual([])
    expect(statsStore.summary.data).toBeNull()

    notificationsStore.stopPolling()
    wrapper.unmount()
  })

  it('discards delayed in-flight responses from a logged-out user after another user logs in', async () => {
    const delayed = {
      complaints: createDeferred(),
      familyGroups: createDeferred(),
      familyAlerts: createDeferred(),
      profile: createDeferred(),
      prefs: createDeferred(),
      devices: createDeferred(),
      adminFeedback: createDeferred(),
      adminSettings: createDeferred(),
      historyDetail: createDeferred(),
      analyze: createDeferred(),
      notifications: createDeferred(),
      statsSummary: createDeferred(),
    }

    const delayedRoutes = [
      ['get', '*/api/v1/complaints', delayed.complaints, { items: [{ id: 'stale-c1' }], total: 1 }],
      ['get', '*/api/v1/family-groups/mine', delayed.familyGroups, { items: [{ id: 'stale-g1' }] }],
      [
        'get',
        '*/api/v1/family-alerts',
        delayed.familyAlerts,
        { items: [{ messageId: 'stale-a1' }], total: 1 },
      ],
      [
        'get',
        '*/api/v1/users/me',
        delayed.profile,
        { id: 'user-a', email: 'ayse.demo@example.com', fullName: 'Ayşe Eski', role: 'user' },
      ],
      [
        'get',
        '*/api/v1/users/me/notification-preferences',
        delayed.prefs,
        { email: false, inApp: false, shareMessageText: true },
      ],
      [
        'get',
        '*/api/v1/users/me/devices',
        delayed.devices,
        { items: [{ id: 'stale-d1' }], total: 1 },
      ],
      [
        'get',
        '*/api/v1/admin/feedback',
        delayed.adminFeedback,
        { items: [{ id: 'stale-f1' }], total: 1 },
      ],
      [
        'get',
        '*/api/v1/admin/settings',
        delayed.adminSettings,
        { 'risk.mediumThreshold': 15, 'risk.highThreshold': 25 },
      ],
      [
        'get',
        '*/api/v1/messages/stale-m1',
        delayed.historyDetail,
        { id: 'stale-m1', text: 'Eski' },
      ],
      ['post', '*/api/v1/messages/analyze', delayed.analyze, { id: 'stale-a', riskScore: 95 }],
      [
        'get',
        '*/api/v1/notifications',
        delayed.notifications,
        { items: [{ id: 'stale-n1', readAt: null }], total: 1 },
      ],
      ['get', '*/api/v1/stats/summary', delayed.statsSummary, { total: 999 }],
    ]

    server.use(
      ...delayedRoutes.map(([method, url, gate, payload]) =>
        http[method](url, async () => {
          await gate.promise
          return HttpResponse.json(payload)
        })
      )
    )

    const authStore = useAuthStore()
    authStore.setTokens('access-a', 'refresh-a')
    authStore.user = {
      id: 'user-a',
      email: 'ayse.demo@example.com',
      fullName: 'Ayşe',
      role: 'user',
    }
    authStore.initialized = true

    const analysisStore = useAnalysisStore()
    const historyStore = useHistoryStore()
    const complaintsStore = useComplaintsStore()
    const familyStore = useFamilyStore()
    const notificationsStore = useNotificationsStore()
    const settingsStore = useSettingsStore()
    const adminStore = useAdminStore()
    const statsStore = useStatsStore()

    await router.push('/analyze')
    await router.isReady()
    const wrapper = mount(AppLayout, {
      global: { plugins: [vuetify, router] },
    })

    const inflight = Promise.allSettled([
      complaintsStore.fetchList(1),
      familyStore.fetchMyGroups(),
      familyStore.fetchAlerts(1),
      settingsStore.fetchProfile(),
      settingsStore.fetchPreferences(),
      settingsStore.fetchDevices(1),
      adminStore.fetchPendingFeedback(1),
      adminStore.fetchSettings(),
      historyStore.fetchDetail('stale-m1'),
      analysisStore.analyze({ text: 'Eski mesaj', channel: 'sms' }),
      notificationsStore.fetchList(1),
      statsStore.fetchSummary(),
    ])
    await flushPromises()

    await wrapper.find('button[aria-label="Çıkış"]').trigger('click')
    await flushPromises()

    const userB = {
      id: 'user-b',
      email: 'mehmet.demo@example.com',
      fullName: 'Mehmet Yeni',
      role: 'user',
    }
    authStore.setTokens('access-b', 'refresh-b')
    authStore.user = userB

    for (const gate of Object.values(delayed)) {
      gate.resolve()
    }
    await inflight
    await flushPromises()

    expect(authStore.user).toEqual(userB)
    expect(complaintsStore.items).toEqual([])
    expect(familyStore.groups).toEqual([])
    expect(familyStore.alerts).toEqual([])
    expect(settingsStore.devices).toEqual([])
    expect(settingsStore.preferencesLoaded).toBe(false)
    expect(settingsStore.preferences.shareMessageText).toBe(false)
    expect(adminStore.feedbackItems).toEqual([])
    expect(adminStore.settings).toEqual({ 'risk.mediumThreshold': 40, 'risk.highThreshold': 70 })
    expect(historyStore.current).toBeNull()
    expect(analysisStore.result).toBeNull()
    expect(notificationsStore.items).toEqual([])
    expect(statsStore.summary.data).toBeNull()

    notificationsStore.stopPolling()
    wrapper.unmount()
  })

  it('exposes a single pre-mounted status region on AnalyzeView and updates concise summary for low, medium, and high risk', async () => {
    const analysisStore = useAnalysisStore()
    const wrapper = mount(AnalyzeView, {
      global: { plugins: [vuetify, router] },
    })
    await flushPromises()

    const statusRegions = wrapper.findAll('[role="status"]')
    expect(statusRegions).toHaveLength(1)

    const announcement = wrapper.find('[data-testid="analysis-status-announcement"]')
    expect(announcement.exists()).toBe(true)
    expect(announcement.attributes('role')).toBe('status')
    expect(announcement.attributes('aria-live')).toBe('polite')
    expect(announcement.attributes('aria-atomic')).toBe('true')
    expect(announcement.text()).toBe('')

    const cases = [
      {
        riskLevel: 'low',
        label: 'normal',
        riskScore: 10,
        text: 'Merhaba, akşam yemeğe geliyorum.',
        expectedRisk: tr.riskLevels.low.label,
        expectedLabel: tr.labels.normal,
      },
      {
        riskLevel: 'medium',
        label: 'advertisement',
        riskScore: 55,
        text: 'Hafta sonuna özel indirim fırsatlarını kaçırmayın.',
        expectedRisk: tr.riskLevels.medium.label,
        expectedLabel: tr.labels.advertisement,
      },
      {
        riskLevel: 'high',
        label: 'fraud',
        riskScore: 92,
        text: 'Hesabınız bloke edildi, şifrenizi hemen doğrulayın.',
        expectedRisk: tr.riskLevels.high.label,
        expectedLabel: tr.labels.fraud,
      },
    ]

    for (const sample of cases) {
      analysisStore.result = {
        id: '6650a0000000000000000051',
        label: sample.label,
        riskScore: sample.riskScore,
        riskLevel: sample.riskLevel,
        triggers: [],
        links: [],
        recommendations: [],
        familyNotified: false,
        steps: [],
      }
      analysisStore.analyzedText = sample.text
      await nextTick()

      expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
      expect(announcement.text()).toContain(sample.expectedRisk)
      expect(announcement.text()).toContain(`${sample.riskScore} / 100`)
      expect(announcement.text()).toContain(sample.expectedLabel)
      expect(announcement.find('button').exists()).toBe(false)
      expect(announcement.findComponent({ name: 'ResultCard' }).exists()).toBe(false)
      expect(announcement.findComponent({ name: 'TechnicalDetailPanel' }).exists()).toBe(false)
    }

    analysisStore.result = null
    await nextTick()
    expect(announcement.text()).toBe('')

    wrapper.unmount()
  })

  it('clears previous result and status announcement when starting a new analysis or encountering an error', async () => {
    const secondResponse = createDeferred()
    let callCount = 0

    server.use(
      http.post('*/api/v1/messages/analyze', async () => {
        callCount += 1
        if (callCount === 1) {
          return HttpResponse.json({
            id: 'm-1',
            label: 'fraud',
            riskScore: 100,
            riskLevel: 'high',
            triggers: [],
            links: [],
            recommendations: [],
            familyNotified: false,
            steps: [],
          })
        }
        if (callCount === 2) {
          await secondResponse.promise
          return HttpResponse.json({
            id: 'm-2',
            label: 'fraud',
            riskScore: 100,
            riskLevel: 'high',
            triggers: [],
            links: [],
            recommendations: [],
            familyNotified: false,
            steps: [],
          })
        }
        return HttpResponse.json(
          { error: { code: 'ML_UNAVAILABLE', message: 'Servis geçici olarak kullanılamıyor.' } },
          { status: 503 }
        )
      })
    )

    const analysisStore = useAnalysisStore()
    const wrapper = mount(AnalyzeView, {
      global: { plugins: [vuetify, router] },
    })
    await flushPromises()

    const announcement = wrapper.find('[data-testid="analysis-status-announcement"]')

    await analysisStore.analyze({ text: 'İlk yüksek riskli mesaj', channel: 'sms' })
    await nextTick()
    expect(analysisStore.result?.id).toBe('m-1')
    expect(announcement.text()).toContain(tr.riskLevels.high.label)
    expect(announcement.text()).toContain('100 / 100')
    expect(announcement.text()).toContain(tr.labels.fraud)

    const secondPromise = analysisStore.analyze({
      text: 'İkinci aynı skorlu mesaj',
      channel: 'sms',
    })
    await flushPromises()
    expect(analysisStore.loading).toBe(true)
    expect(analysisStore.result).toBeNull()
    expect(announcement.text()).toBe('')

    secondResponse.resolve()
    await secondPromise
    await nextTick()
    expect(analysisStore.loading).toBe(false)
    expect(analysisStore.result?.id).toBe('m-2')
    expect(announcement.text()).toContain('100 / 100')
    expect(announcement.text()).toContain(tr.labels.fraud)

    await expect(
      analysisStore.analyze({ text: 'Hata verecek üçüncü mesaj', channel: 'sms' })
    ).rejects.toMatchObject({ status: 503 })
    await nextTick()
    expect(analysisStore.result).toBeNull()
    expect(announcement.text()).toBe('')

    wrapper.unmount()
  })
})
