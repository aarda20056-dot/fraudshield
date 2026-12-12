import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import { useSettingsStore } from '@/stores/settings.js'
import AdminSettingsView from '@/views/AdminSettingsView.vue'

const server = setupServer()

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe('Settings persistence and AdminSettingsView validation', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    document.documentElement.classList.remove('large-text')
  })

  it('persists largeText preference in localStorage and sends full 3-key preference PUT payload', async () => {
    let putBody = null
    server.use(
      http.put('*/api/v1/users/me/notification-preferences', async ({ request }) => {
        putBody = await request.json()
        return HttpResponse.json(putBody)
      })
    )

    const store = useSettingsStore()
    store.setLargeText(true)
    expect(localStorage.getItem('fs_large_text')).toBe('true')
    expect(document.documentElement.classList.contains('large-text')).toBe(true)

    await store.savePreferences({ email: false, inApp: true, shareMessageText: true })
    expect(putBody).toEqual({ email: false, inApp: true, shareMessageText: true })
  })

  it('validates risk threshold ordering and resets to 40 / 70', async () => {
    let savedPayload = null
    server.use(
      http.get('*/api/v1/admin/settings', () =>
        HttpResponse.json({ 'risk.mediumThreshold': 45, 'risk.highThreshold': 75 })
      ),
      http.put('*/api/v1/admin/settings', async ({ request }) => {
        savedPayload = await request.json()
        return HttpResponse.json(savedPayload)
      })
    )

    const wrapper = mount(AdminSettingsView, { global: { plugins: [vuetify] } })
    await new Promise((r) => setTimeout(r, 20))

    await wrapper.find('[data-testid="input-medium-threshold"] input').setValue(80)
    await wrapper.find('[data-testid="input-high-threshold"] input').setValue(70)
    await wrapper.find('form').trigger('submit')

    expect(wrapper.text()).toContain('0 < Orta Risk < Yüksek Risk ≤ 100')
    expect(savedPayload).toBeNull()

    await wrapper.find('[data-testid="admin-settings-reset"]').trigger('click')
    await new Promise((r) => setTimeout(r, 20))

    expect(savedPayload).toEqual({ 'risk.mediumThreshold': 40, 'risk.highThreshold': 70 })
    wrapper.unmount()
  })
})
