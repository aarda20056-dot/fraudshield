import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import axios from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { healthHandlers } from '@/mocks/handlers/health.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { adminHandlers } from '@/mocks/handlers/admin.js'
import { mockState } from '@/mocks/state.js'
import { demoDevices, demoUsers, makeMockAccessToken } from '@/mocks/fixtures/users.js'
import { initialMessages } from '@/mocks/fixtures/messages.js'
import { initialComplaints } from '@/mocks/fixtures/complaints.js'
import { initialFamilyAlerts, initialFamilyGroups } from '@/mocks/fixtures/family.js'
import { initialNotifications } from '@/mocks/fixtures/notifications.js'
import { mockEducationContents } from '@/mocks/fixtures/education.js'
import { initialAdminFeedback, initialAdminSettings } from '@/mocks/fixtures/admin.js'
import { useAuthStore } from '@/stores/auth.js'
import { useAdminStore } from '@/stores/admin.js'
import { useHealthStore } from '@/stores/health.js'
import ModeIndicator from '@/components/ModeIndicator.vue'
import SettingsView from '@/views/SettingsView.vue'
import AdminSettingsView from '@/views/AdminSettingsView.vue'
import AdminFeedbackView from '@/views/AdminFeedbackView.vue'
import SummaryTiles from '@/components/charts/SummaryTiles.vue'
import WeeklyByCategoryChart from '@/components/charts/WeeklyByCategoryChart.vue'
import TopReportedNumbersChart from '@/components/charts/TopReportedNumbersChart.vue'
import MaliciousDomainsChart from '@/components/charts/MaliciousDomainsChart.vue'
import tr from '@/locales/tr.js'

const server = setupServer(
  ...authHandlers,
  ...healthHandlers,
  ...notificationHandlers,
  ...adminHandlers
)

const originalApiAdapter = api.defaults.adapter
const originalAxiosAdapter = axios.defaults.adapter

function resetStateFromFixtures() {
  Object.assign(mockState, {
    users: structuredClone(demoUsers),
    devices: structuredClone(demoDevices),
    currentUserId: demoUsers[0].id,
    messages: structuredClone(initialMessages),
    complaints: structuredClone(initialComplaints),
    familyGroups: structuredClone(initialFamilyGroups),
    familyAlerts: structuredClone(initialFamilyAlerts),
    notifications: structuredClone(initialNotifications),
    educationContents: structuredClone(mockEducationContents),
    adminFeedback: structuredClone(initialAdminFeedback),
    adminSettings: structuredClone(initialAdminSettings),
  })
}

function makeHealthResponse(overrides = {}) {
  return {
    status: 'ok',
    modes: { modelBackend: 'real', safeBrowsingMode: 'live' },
    modelVersion: 'v1.0',
    services: {
      mongo: 'up',
      mlService: 'up',
      linkCheck: 'up',
      notification: 'up',
      complaintSoap: 'up',
    },
    ...overrides,
  }
}

function readModeAriaLabel(wrapper) {
  return wrapper.find('[data-testid="mode-indicator"]').attributes('aria-label')
}

async function submitThresholdForm(wrapper, mediumVal, highVal) {
  await wrapper.find('[data-testid="input-medium-threshold"] input').setValue(mediumVal)
  await wrapper.find('[data-testid="input-high-threshold"] input').setValue(highVal)
  await wrapper.find('form').trigger('submit')
}

function findOverlayButton(labelSubstring) {
  return Array.from(document.body.querySelectorAll('.v-overlay-container button')).find((btn) =>
    btn.textContent.includes(labelSubstring)
  )
}

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  axios.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})

describe('K5-12 ModeIndicator, SettingsView, and Admin views unit tests', () => {
  const vuetify = createTestVuetify()
  const mountedWrappers = []

  function mountTracked(component, options = {}) {
    const wrapper = mount(component, {
      global: { plugins: [vuetify] },
      ...options,
    })
    mountedWrappers.push(wrapper)
    return wrapper
  }

  function signInAs(user) {
    const authStore = useAuthStore()
    authStore.user = user
    authStore.setTokens(makeMockAccessToken(user), `refresh-${user.id}`)
    mockState.currentUserId = user.id
    return authStore
  }

  beforeEach(() => {
    resetStateFromFixtures()
    setActivePinia(createPinia())
    localStorage.clear()
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop().unmount()
    }
    useHealthStore().stopPolling()
    vi.unstubAllEnvs()
    resetStateFromFixtures()
    localStorage.clear()
    document.documentElement.classList.remove('large-text')
    document.body.innerHTML = ''
    server.resetHandlers()
  })

  afterAll(() => {
    api.defaults.adapter = originalApiAdapter
    axios.defaults.adapter = originalAxiosAdapter
    server.close()
  })

  it('ModeIndicator distinguishes live, stub ML, mock link-check, VITE_USE_MOCKS=true, partialUnknown, and network unreachable', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'false')
    setActivePinia(createPinia())

    server.use(http.get('*/health', () => HttpResponse.json(makeHealthResponse())))
    const wrapper = mountTracked(ModeIndicator)
    const healthStore = useHealthStore()

    await vi.waitFor(() => {
      expect(readModeAriaLabel(wrapper)).toContain(tr.modes.states.live)
    })

    const modeScenarios = [
      [{ modelBackend: 'stub', safeBrowsingMode: 'live' }, tr.modes.warnings.mockMode],
      [{ modelBackend: 'real', safeBrowsingMode: 'mock' }, tr.modes.warnings.mockMode],
      [{ modelBackend: 'real', safeBrowsingMode: null }, tr.modes.states.partialUnknown],
    ]
    for (const [modes, expectedLabel] of modeScenarios) {
      server.use(http.get('*/health', () => HttpResponse.json(makeHealthResponse({ modes }))))
      await healthStore.fetchHealth()
      await nextTick()
      expect(readModeAriaLabel(wrapper)).toContain(expectedLabel)
    }

    server.use(http.get('*/health', () => HttpResponse.error()))
    await healthStore.fetchHealth()
    await nextTick()
    expect(healthStore.unreachable).toBe(true)
    expect(healthStore.modes.modelBackend).toBe('unknown')
    expect(readModeAriaLabel(wrapper)).toContain(tr.modes.warnings.gatewayUnreachable)

    healthStore.stopPolling()
    wrapper.unmount()

    vi.stubEnv('VITE_USE_MOCKS', 'true')
    setActivePinia(createPinia())
    server.use(http.get('*/health', () => HttpResponse.json(makeHealthResponse())))
    const mockEnvWrapper = mountTracked(ModeIndicator)
    await vi.waitFor(() => {
      expect(readModeAriaLabel(mockEnvWrapper)).toContain(tr.modes.warnings.mockMode)
    })
  })

  it('SettingsView verifies strict 3-field PUT payloads, share cancel without PUT, error rollback, and large-text', async () => {
    signInAs(mockState.users[0])

    let putCalls = 0
    const capturedBodies = []
    server.use(
      http.put('*/api/v1/users/me/notification-preferences', async ({ request }) => {
        putCalls += 1
        const body = await request.json()
        capturedBodies.push(body)
        mockState.users[0].preferences.notifications.email = body.email
        mockState.users[0].preferences.notifications.inApp = body.inApp
        mockState.users[0].preferences.shareMessageText = body.shareMessageText
        return HttpResponse.json(body)
      })
    )

    const wrapper = mountTracked(SettingsView, { attachTo: document.body })

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="pref-email-switch"] input').exists()).toBe(true)
    })

    for (const cardId of ['profile', 'prefs', 'share', 'devices', 'appearance']) {
      expect(wrapper.find(`[data-testid="settings-${cardId}-card"]`).exists()).toBe(true)
    }

    await wrapper.find('[data-testid="pref-share-switch"] input').setValue(true)
    await nextTick()

    const cancelBtn = findOverlayButton(tr.buttons.cancel)
    expect(cancelBtn).toBeTruthy()
    cancelBtn.click()
    await flushPromises()

    await vi.waitFor(() => {
      expect(document.body.querySelector('.v-overlay-container .v-overlay--active')).toBeNull()
    })
    await flushPromises()
    expect(putCalls).toBe(0)
    expect(wrapper.find('[data-testid="pref-share-switch"] input').element.checked).toBe(false)
    expect(mockState.users[0].preferences.shareMessageText).toBe(false)

    await wrapper.find('[data-testid="pref-email-switch"] input').setValue(false)
    await vi.waitFor(() => {
      expect(putCalls).toBe(1)
    })
    expect(capturedBodies[0]).toEqual({ email: false, inApp: true, shareMessageText: false })

    await wrapper.find('[data-testid="pref-share-switch"] input').setValue(true)
    await nextTick()
    const confirmShareBtn = findOverlayButton('Paylaşımı aç')
    expect(confirmShareBtn).toBeTruthy()
    confirmShareBtn.click()

    await vi.waitFor(() => {
      expect(putCalls).toBe(2)
    })
    expect(capturedBodies[1]).toEqual({ email: false, inApp: true, shareMessageText: true })

    await wrapper.find('[data-testid="pref-email-switch"] input').setValue(true)
    await vi.waitFor(() => {
      expect(putCalls).toBe(3)
    })

    server.use(
      http.put('*/api/v1/users/me/notification-preferences', () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'Tercih kaydedilemedi.', requestId: 'req-pref-err' },
          { status: 500 }
        )
      )
    )
    await wrapper.find('[data-testid="pref-email-switch"] input').setValue(false)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="settings-prefs-card"]').text()).toContain(
        tr.errors.INTERNAL_ERROR
      )
      expect(wrapper.find('[data-testid="pref-email-switch"] input').element.checked).toBe(true)
    })

    await wrapper.find('[data-testid="appearance-large-text-switch"] input').setValue(true)
    expect(document.documentElement.classList.contains('large-text')).toBe(true)
  })

  it('AdminSettingsView rejects inverted and equal thresholds without changing settings, then saves valid thresholds', async () => {
    signInAs(mockState.users[2])

    let adminPutCalls = 0
    server.use(
      http.put('*/api/v1/admin/settings', async ({ request }) => {
        adminPutCalls += 1
        const body = await request.json()
        mockState.adminSettings['risk.mediumThreshold'] = body['risk.mediumThreshold']
        mockState.adminSettings['risk.highThreshold'] = body['risk.highThreshold']
        return HttpResponse.json(mockState.adminSettings)
      })
    )

    const wrapper = mountTracked(AdminSettingsView)
    await flushPromises()
    await vi.waitFor(() => {
      expect(useAdminStore().settingsLoading).toBe(false)
      expect(wrapper.find('[data-testid="input-medium-threshold"] input').exists()).toBe(true)
    })

    for (const [invalidMed, invalidHigh] of [
      ['80', '70'],
      ['70', '70'],
    ]) {
      await submitThresholdForm(wrapper, invalidMed, invalidHigh)
      await nextTick()
      await flushPromises()
      expect(wrapper.text()).toContain('0 < Orta Risk < Yüksek Risk ≤ 100')
      expect(adminPutCalls).toBe(0)
      expect(mockState.adminSettings['risk.mediumThreshold']).toBe(40)
      expect(mockState.adminSettings['risk.highThreshold']).toBe(70)
    }

    await submitThresholdForm(wrapper, '45', '75')
    await vi.waitFor(() => {
      expect(adminPutCalls).toBe(1)
      expect(wrapper.text()).toContain('Sistem risk eşikleri kaydedildi (45 / 75)')
    })
    expect(mockState.adminSettings['risk.mediumThreshold']).toBe(45)
    expect(mockState.adminSettings['risk.highThreshold']).toBe(75)
  })

  it('AdminFeedbackView approves a pending feedback item and removes it from pending list', async () => {
    signInAs(mockState.users[2])

    const wrapper = mountTracked(AdminFeedbackView, { attachTo: document.body })
    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-testid="feedback-item-card"]').length).toBeGreaterThan(0)
    })

    const initialCards = wrapper.findAll('[data-testid="feedback-item-card"]').length
    const targetFeedback = mockState.adminFeedback.find((f) => f.status === 'pending')
    expect(targetFeedback).toBeTruthy()
    await wrapper.find('[data-testid="feedback-approve-btn"]').trigger('click')
    await nextTick()

    const overlayConfirmBtn = findOverlayButton('Onayla')
    expect(overlayConfirmBtn).toBeTruthy()
    overlayConfirmBtn.click()

    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-testid="feedback-item-card"]').length).toBe(initialCards - 1)
      expect(wrapper.text()).toContain('Geri bildirim onaylandı')
    })
    expect(mockState.adminFeedback.find((f) => f.id === targetFeedback.id)?.status).toBe('approved')
  })

  it('chart components display exact pipeline names in their Kaynak attribution line (#58)', () => {
    const cases = [
      [SummaryTiles, 'daily_stats', 'summaryPipeline', 'GET /stats/summary'],
      [
        WeeklyByCategoryChart,
        'risk_events',
        'weeklyByCategoryPipeline',
        'GET /stats/weekly-by-category',
      ],
      [
        TopReportedNumbersChart,
        'reported_numbers',
        'topReportedNumbersPipeline',
        'GET /stats/top-reported-numbers',
      ],
      [
        MaliciousDomainsChart,
        'messages.links[]',
        'maliciousDomainsPipeline',
        'GET /stats/malicious-domains',
      ],
    ]

    for (const [Component, collection, pipeline, endpoint] of cases) {
      const wrapper = mountTracked(Component, { props: { data: null } })
      const text = wrapper.text()
      expect(text).toContain('Kaynak:')
      expect(text).toContain(collection)
      expect(text).toContain(pipeline)
      expect(text).toContain(endpoint)
    }
  })
})
