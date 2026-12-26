import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createTestVuetify } from './setup.js'
import { getChartTheme } from '@/components/charts/chartSetup.js'
import LoginView from '@/views/LoginView.vue'
import RegisterView from '@/views/RegisterView.vue'
import ForbiddenView from '@/views/ForbiddenView.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import AdminSettingsView from '@/views/AdminSettingsView.vue'
import { useAdminStore } from '@/stores/admin.js'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>landing</div>' } },
      { path: '/login', component: { template: '<div>login</div>' } },
      { path: '/register', component: { template: '<div>register</div>' } },
      { path: '/analyze', component: { template: '<div>analyze</div>' } },
    ],
  })
}

describe('K5-15 görünüm tasarım dili ve grafik belirteçleri', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('LoginView ve RegisterView tanıtım sayfasına dönüş bağlantısı içerir', async () => {
    const router = makeRouter()
    await router.push('/login')
    await router.isReady()

    for (const View of [LoginView, RegisterView]) {
      const wrapper = mount(View, { global: { plugins: [vuetify, router] } })
      await flushPromises()
      const back = wrapper.find('a[href="/"]')
      expect(back.exists()).toBe(true)
      expect(back.text()).toContain('Tanıtım sayfasına dön')
      wrapper.unmount()
    }
  })

  it('ForbiddenView ve NotFoundView panele ve tanıtım sayfasına dönüş düğmeleri içerir', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()

    for (const [View, heading] of [
      [ForbiddenView, 'Bu Sayfaya Erişim Yetkiniz Yok (403)'],
      [NotFoundView, 'Sayfa Bulunamadı (404)'],
    ]) {
      const wrapper = mount(View, { global: { plugins: [vuetify, router] } })
      await flushPromises()
      expect(wrapper.text()).toContain(heading)
      expect(wrapper.find('a[href="/analyze"]').exists()).toBe(true)
      expect(wrapper.find('a[href="/"]').exists()).toBe(true)
      wrapper.unmount()
    }
  })

  it('AdminSettingsView önizleme şeridi sabit hex yerine token sınıfları kullanır', async () => {
    const adminStore = useAdminStore()
    adminStore.fetchSettings = async () => {}
    adminStore.settingsLoading = false
    adminStore.settings = { 'risk.mediumThreshold': 40, 'risk.highThreshold': 70 }

    const wrapper = mount(AdminSettingsView, { global: { plugins: [vuetify] } })
    await flushPromises()

    const strip = wrapper.find('[data-testid="threshold-preview-strip"]')
    expect(strip.find('.fs-band-low').exists()).toBe(true)
    expect(strip.find('.fs-band-medium').exists()).toBe(true)
    expect(strip.find('.fs-band-high').exists()).toBe(true)
    expect(wrapper.html()).not.toMatch(/#DCFCE7|#FEF9C3|#FEE2E2/i)
    wrapper.unmount()
  })

  it('getChartTheme koyu ve açık tema için Geist yazı tipini ve ayrı paletleri döndürür', () => {
    const dark = getChartTheme(false)
    const light = getChartTheme(true)

    expect(dark.fontFamily).toContain('Geist')
    expect(light.fontFamily).toContain('Geist')
    expect(dark.monoFamily).toContain('Geist Mono')
    expect(dark.palette[0]).toBe('#c2eae0')
    expect(light.palette[0]).toBe('#0e6b5a')
    expect(dark.gridColor).not.toBe(light.gridColor)
  })
})
