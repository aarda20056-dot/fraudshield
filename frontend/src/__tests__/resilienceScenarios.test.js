import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { setupServer } from 'msw/node'
import { createTestVuetify } from './setup.js'
import api from '@/services/api.js'
import router from '@/router/index.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'
import { complaintHandlers } from '@/mocks/handlers/complaints.js'
import { educationHandlers } from '@/mocks/handlers/education.js'
import { statsHandlers } from '@/mocks/handlers/stats.js'
import { notificationHandlers } from '@/mocks/handlers/notifications.js'
import AnalyzeView from '@/views/AnalyzeView.vue'
import ComplaintsView from '@/views/ComplaintsView.vue'
import HistoryView from '@/views/HistoryView.vue'
import NotificationsView from '@/views/NotificationsView.vue'
import tr from '@/locales/tr.js'

const server = setupServer(
  ...messageHandlers,
  ...complaintHandlers,
  ...educationHandlers,
  ...statsHandlers,
  ...notificationHandlers
)

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})
afterEach(() => {
  localStorage.clear()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('MSW resilience error and empty scenarios', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('renders Turkish ML_UNAVAILABLE ErrorBox with requestId on 503 scenario in AnalyzeView', async () => {
    localStorage.setItem('x-mock-scenario', '503')
    const wrapper = mount(AnalyzeView, {
      global: { plugins: [vuetify, router] },
    })

    await wrapper.find('textarea').setValue('Şifrenizi acil girin')
    await wrapper.find('form').trigger('submit')
    await new Promise((r) => setTimeout(r, 40))

    expect(wrapper.text()).toContain(tr.errors.ML_UNAVAILABLE)
    expect(wrapper.text()).toContain('İstek Kimliği:')
    wrapper.unmount()
  })

  it('renders Turkish COMPLAINT_SERVICE_UNAVAILABLE ErrorBox and Retry on 502 in ComplaintsView', async () => {
    localStorage.setItem('x-mock-scenario', '502')
    const wrapper = mount(ComplaintsView, {
      global: { plugins: [vuetify, router] },
    })

    await new Promise((r) => setTimeout(r, 60))
    expect(wrapper.text()).toContain(tr.errors.COMPLAINT_SERVICE_UNAVAILABLE)
    expect(wrapper.text()).toContain(tr.buttons.retry)
    wrapper.unmount()
  })

  it('renders EmptyState on empty scenario in HistoryView and NotificationsView', async () => {
    localStorage.setItem('x-mock-scenario', 'empty')
    const histWrapper = mount(HistoryView, {
      global: { plugins: [vuetify, router] },
    })
    const notifWrapper = mount(NotificationsView, {
      global: { plugins: [vuetify, router] },
    })

    await new Promise((r) => setTimeout(r, 40))
    expect(histWrapper.text()).toContain('Kayıtlı mesaj bulunamadı')
    expect(notifWrapper.text()).toContain('Henüz bildiriminiz yok')
    histWrapper.unmount()
    notifWrapper.unmount()
  })
})
