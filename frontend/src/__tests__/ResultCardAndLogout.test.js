import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import router from '@/router/index.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { educationHandlers } from '@/mocks/handlers/education.js'
import { healthHandlers } from '@/mocks/handlers/health.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { useAuthStore } from '@/stores/auth.js'
import { useAnalysisStore } from '@/stores/analysis.js'
import { useHistoryStore } from '@/stores/history.js'
import { useComplaintsStore } from '@/stores/complaints.js'
import { useFamilyStore } from '@/stores/family.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import { useSettingsStore } from '@/stores/settings.js'
import { useAdminStore } from '@/stores/admin.js'
import AppLayout from '@/components/AppLayout.vue'
import ResultCard from '@/components/ResultCard.vue'

const server = setupServer(
  ...authHandlers,
  ...educationHandlers,
  ...healthHandlers,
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

    notificationsStore.stopPolling()
    wrapper.unmount()
  })
})
