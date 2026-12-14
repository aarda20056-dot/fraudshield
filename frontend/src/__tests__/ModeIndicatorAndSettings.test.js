import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import axios from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import { adminHandlers } from '@/mocks/handlers/admin.js'
import { mockState } from '@/mocks/state.js'
import { makeMockAccessToken } from '@/mocks/fixtures/users.js'
import { useAuthStore } from '@/stores/auth.js'
import { useHealthStore } from '@/stores/health.js'
import ModeIndicator from '@/components/ModeIndicator.vue'
import SettingsView from '@/views/SettingsView.vue'
import AdminSettingsView from '@/views/AdminSettingsView.vue'
import AdminFeedbackView from '@/views/AdminFeedbackView.vue'
import tr from '@/locales/tr.js'

const server = setupServer(...authHandlers, ...notificationHandlers, ...adminHandlers)

const originalApiAdapter = api.defaults.adapter
const originalAxiosAdapter = axios.defaults.adapter

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  axios.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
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

describe('K5-12 ModeIndicator, SettingsView, and Admin views unit tests', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    mockState.currentUserId = mockState.users[0].id
  })

  it('ModeIndicator reflects live, mock/stub, and unreachable /health states and clears stale values', async () => {
    server.use(
      http.get('*/health', () =>
        HttpResponse.json({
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
        })
      )
    )

    const wrapper = mount(ModeIndicator, {
      global: { plugins: [vuetify] },
    })
    const healthStore = useHealthStore()

    await new Promise((r) => setTimeout(r, 40))
    expect(wrapper.find('[data-testid="mode-indicator"]').text()).toContain(tr.modes.states.live)

    server.use(
      http.get('*/health', () =>
        HttpResponse.json({
          status: 'ok',
          modes: { modelBackend: 'stub', safeBrowsingMode: 'mock' },
          modelVersion: 'v1.0-stub',
          services: {
            mongo: 'up',
            mlService: 'up',
            linkCheck: 'up',
            notification: 'up',
            complaintSoap: 'up',
          },
        })
      )
    )
    await healthStore.fetchHealth()
    await nextTick()
    expect(wrapper.find('[data-testid="mode-indicator"]').text()).toContain(
      tr.modes.warnings.mockMode
    )

    server.use(http.get('*/health', () => HttpResponse.json({ code: 'DOWN' }, { status: 503 })))
    await healthStore.fetchHealth()
    await nextTick()
    expect(healthStore.unreachable).toBe(true)
    expect(healthStore.modes.modelBackend).toBe('unknown')
    expect(wrapper.find('[data-testid="mode-indicator"]').text()).toContain(
      tr.modes.warnings.gatewayUnreachable
    )

    healthStore.stopPolling()
    wrapper.unmount()
  })

  it('SettingsView renders 5 sections, cancels share confirmation cleanly, surfaces PUT errors, and toggles large-text', async () => {
    const authStore = useAuthStore()
    authStore.user = mockState.users[0]
    authStore.setTokens(makeMockAccessToken(mockState.users[0]), 'refresh-ayse')

    const wrapper = mount(SettingsView, {
      attachTo: document.body,
      global: { plugins: [vuetify] },
    })
    await new Promise((r) => setTimeout(r, 50))

    expect(wrapper.find('[data-testid="settings-profile-card"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-prefs-card"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-share-card"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-devices-card"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-appearance-card"]').exists()).toBe(true)

    const shareInput = wrapper.find('[data-testid="pref-share-switch"] input')
    await shareInput.setValue(true)
    await nextTick()

    const cancelBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent.includes(tr.buttons.cancel)
    )
    expect(cancelBtn).toBeTruthy()
    cancelBtn.click()
    await nextTick()
    expect(mockState.users[0].preferences.shareMessageText).toBe(false)

    server.use(
      http.put('*/api/v1/users/me/notification-preferences', () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'Tercih kaydedilemedi.', requestId: 'req-pref-err' },
          { status: 500 }
        )
      )
    )
    const emailInput = wrapper.find('[data-testid="pref-email-switch"] input')
    await emailInput.setValue(false)
    await new Promise((r) => setTimeout(r, 40))
    expect(wrapper.find('[data-testid="settings-prefs-card"]').text()).toContain(
      tr.errors.INTERNAL_ERROR
    )

    const largeSwitch = wrapper.find('[data-testid="appearance-large-text-switch"] input')
    await largeSwitch.setValue(true)
    expect(document.documentElement.classList.contains('large-text')).toBe(true)

    wrapper.unmount()
  })

  it('AdminSettingsView validates threshold ordering and saves valid settings', async () => {
    const admin = mockState.users[2]
    const authStore = useAuthStore()
    authStore.user = admin
    authStore.setTokens(makeMockAccessToken(admin), 'refresh-admin')
    mockState.currentUserId = admin.id

    const wrapper = mount(AdminSettingsView, {
      global: { plugins: [vuetify] },
    })
    await new Promise((r) => setTimeout(r, 40))

    await wrapper.find('[data-testid="input-medium-threshold"] input').setValue('80')
    await wrapper.find('[data-testid="input-high-threshold"] input').setValue('70')
    await wrapper.find('form').trigger('submit')
    await nextTick()
    expect(wrapper.text()).toContain('0 < Orta Risk < Yüksek Risk ≤ 100')

    await wrapper.find('[data-testid="input-medium-threshold"] input').setValue('45')
    await wrapper.find('[data-testid="input-high-threshold"] input').setValue('75')
    await wrapper.find('form').trigger('submit')
    await new Promise((r) => setTimeout(r, 40))

    expect(mockState.adminSettings['risk.mediumThreshold']).toBe(45)
    expect(mockState.adminSettings['risk.highThreshold']).toBe(75)
    expect(wrapper.text()).toContain('Sistem risk eşikleri kaydedildi (45 / 75)')

    wrapper.unmount()
  })

  it('AdminFeedbackView approves a pending feedback item and removes it from pending list', async () => {
    const admin = mockState.users[2]
    const authStore = useAuthStore()
    authStore.user = admin
    authStore.setTokens(makeMockAccessToken(admin), 'refresh-admin')
    mockState.currentUserId = admin.id

    const wrapper = mount(AdminFeedbackView, {
      attachTo: document.body,
      global: { plugins: [vuetify] },
    })
    await new Promise((r) => setTimeout(r, 50))

    const initialCards = wrapper.findAll('[data-testid="feedback-item-card"]').length
    expect(initialCards).toBeGreaterThan(0)

    await wrapper.find('[data-testid="feedback-approve-btn"]').trigger('click')
    await nextTick()

    const overlayConfirmBtn = Array.from(
      document.body.querySelectorAll('.v-overlay-container button')
    ).find((b) => b.textContent.includes('Onayla'))
    expect(overlayConfirmBtn).toBeTruthy()
    overlayConfirmBtn.click()
    await new Promise((r) => setTimeout(r, 50))

    expect(wrapper.findAll('[data-testid="feedback-item-card"]').length).toBe(initialCards - 1)
    expect(wrapper.text()).toContain('Geri bildirim onaylandı')

    wrapper.unmount()
  })
})
