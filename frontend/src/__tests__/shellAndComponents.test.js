import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createTestVuetify } from './setup.js'
import { THEME_STORAGE_KEY, resetAppThemeForTests } from '@/composables/useAppTheme.js'
import { useAuthStore } from '@/stores/auth.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import { useHealthStore } from '@/stores/health.js'
import AppLayout from '@/components/AppLayout.vue'
import ResultCard from '@/components/ResultCard.vue'
import HighlightedText from '@/components/HighlightedText.vue'

function makeTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/analyze', component: { template: '<div>analyze</div>' } },
      { path: '/history', component: { template: '<div>history</div>' } },
      { path: '/family', component: { template: '<div>family</div>' } },
      { path: '/complaints', component: { template: '<div>complaints</div>' } },
      { path: '/notifications', component: { template: '<div>notifications</div>' } },
      { path: '/education', component: { template: '<div>education</div>' } },
      { path: '/education/:slug', component: { template: '<div>edu-detail</div>' } },
      { path: '/settings', component: { template: '<div>settings</div>' } },
      { path: '/admin/stats', component: { template: '<div>admin-stats</div>' } },
      { path: '/admin/feedback', component: { template: '<div>admin-feedback</div>' } },
      { path: '/admin/settings', component: { template: '<div>admin-settings</div>' } },
      { path: '/login', component: { template: '<div>login</div>' } },
    ],
  })
}

describe('K5-14 panel kabuğu ve ortak bileşenler', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    document.documentElement.classList.remove(
      'fs-theme-light',
      'fs-landing',
      'fs-landing-light',
      'large-text'
    )
    resetAppThemeForTests()
  })

  afterEach(() => {
    useNotificationsStore().stopPolling()
    useHealthStore().stopPolling()
    localStorage.clear()
    document.documentElement.classList.remove(
      'fs-theme-light',
      'fs-landing',
      'fs-landing-light',
      'large-text'
    )
    resetAppThemeForTests()
  })

  it('AppLayout logo /analyze adresine bağlanır, tema ve büyük yazı anahtarlarını yönetir', async () => {
    const router = makeTestRouter()
    await router.push('/analyze')
    await router.isReady()

    const authStore = useAuthStore()
    authStore.user = {
      id: 'u1',
      fullName: 'Ayşe Demo',
      email: 'ayse.demo@example.com',
      role: 'user',
    }
    authStore.setTokens('access-1', 'refresh-1')

    const wrapper = mount(AppLayout, {
      global: { plugins: [vuetify, router] },
    })
    await flushPromises()

    expect(wrapper.find('.fs-brand-link').attributes('href')).toBe('/analyze')
    expect(wrapper.find('[data-testid="admin-nav-heading"]').exists()).toBe(false)

    await wrapper.find('[data-testid="theme-toggle"]').trigger('click')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.documentElement.classList.contains('fs-theme-light')).toBe(true)

    const largeBtn = wrapper.find('[data-testid="large-text-toggle"]')
    expect(largeBtn.attributes('aria-pressed')).toBe('false')
    await largeBtn.trigger('click')
    expect(localStorage.getItem('fs_large_text')).toBe('true')
    expect(document.documentElement.classList.contains('large-text')).toBe(true)
    expect(largeBtn.attributes('aria-pressed')).toBe('true')

    wrapper.unmount()
  })

  it('AppLayout yönetici rolünde YÖNETİCİ başlığını gösterir', async () => {
    const router = makeTestRouter()
    await router.push('/analyze')
    await router.isReady()

    const authStore = useAuthStore()
    authStore.user = {
      id: 'a1',
      fullName: 'Yönetici Demo',
      email: 'admin.demo@example.com',
      role: 'admin',
    }
    authStore.setTokens('access-a', 'refresh-a')

    const wrapper = mount(AppLayout, {
      global: { plugins: [vuetify, router] },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="admin-nav-heading"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="admin-nav-heading"]').text()).toBe('Yönetici')

    wrapper.unmount()
  })

  it.each([
    ['low', false],
    ['medium', true],
    ['high', true],
  ])('ResultCard %s riskte dolandırıcılığı öğren düğmesi: %s', async (riskLevel, visible) => {
    const router = makeTestRouter()
    await router.push('/analyze')
    await router.isReady()

    const wrapper = mount(ResultCard, {
      props: {
        result: { id: 'res-2', label: 'fraud', riskLevel, riskScore: 10, triggers: [], links: [] },
        messageText: 'https://www.turkiye.gov.tr/',
        onSubmitFeedback: async () => ({ ok: true }),
      },
      global: { plugins: [vuetify, router, createPinia()] },
    })

    expect(wrapper.find('[data-testid="learn-scam-link"]').exists()).toBe(visible)
  })

  it('ResultCard tek özet aria-live bölgesi, kategori etiketleri ve token tabanlı öneri kutusu çizer', async () => {
    const router = makeTestRouter()
    await router.push('/analyze')
    await router.isReady()

    const wrapper = mount(ResultCard, {
      props: {
        result: {
          id: 'res-1',
          label: 'fraud',
          riskLevel: 'high',
          riskScore: 91,
          familyNotified: true,
          triggers: [
            { term: 'şifrenizi', category: 'credential-request' },
            { term: 'Acil', category: 'urgency' },
          ],
          links: [
            {
              url: 'http://phish.example',
              verdict: 'malicious',
              source: 'safe_browsing',
            },
          ],
          recommendations: ['Bağlantıya tıklamayın.', 'Bankanızı arayın.'],
        },
        messageText: 'Acil olarak şifrenizi giriniz.',
        onSubmitFeedback: vi.fn(),
      },
      global: { plugins: [vuetify, router] },
    })
    await flushPromises()

    const liveRegion = wrapper.find('[aria-live="polite"][aria-atomic="true"]')
    expect(liveRegion.exists()).toBe(true)
    expect(liveRegion.text()).toContain('Yüksek Risk')
    expect(liveRegion.text()).toContain('91 / 100')

    expect(wrapper.findAll('.fs-trigger-chip')).toHaveLength(2)
    expect(wrapper.find('.fs-family-notice').exists()).toBe(true)
    expect(wrapper.find('.fs-rec-box').exists()).toBe(true)
    expect(wrapper.html()).not.toContain('#dbeafe')

    wrapper.unmount()
  })

  it('HighlightedText şüpheli ifadeyi fs-mark sınıfıyla (token tabanlı) işaretler', () => {
    const wrapper = mount(HighlightedText, {
      props: {
        text: 'Acil ödeme yapınız.',
        triggers: [{ term: 'Acil', category: 'urgency' }],
      },
      global: { plugins: [vuetify] },
    })

    const mark = wrapper.find('mark.fs-mark')
    expect(mark.exists()).toBe(true)
    expect(mark.text()).toContain('Acil')
    expect(wrapper.html()).not.toContain('#fef08a')
  })
})
