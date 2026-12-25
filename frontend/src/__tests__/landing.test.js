import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth.js'
import router from '@/router/index.js'
import LandingView from '@/views/LandingView.vue'
import { highlightSegments } from '@/components/landing/highlight.js'
import { TRY_SAMPLES } from '@/components/landing/landingSamples.js'

function mountLanding() {
  return mount(LandingView, { global: { plugins: [router] }, attachTo: document.body })
}

describe('Tanıtım sayfası', () => {
  let pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('misafiri kök adreste tanıtım sayfasına, oturum açmış kullanıcıyı panele götürür', async () => {
    await router.push('/')
    await router.isReady()
    expect(router.currentRoute.value.name).toBe('landing')
    expect(router.currentRoute.value.meta.bare).toBe(true)

    const authStore = useAuthStore()
    authStore.setTokens('valid-user-token', 'valid-refresh')
    authStore.user = { id: 'u1', email: 'ayse@example.com', fullName: 'Ayşe', role: 'user' }

    await router.push('/login')
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/analyze')
  })

  it('başlığı, bölümleri ve giriş bağlantılarını çizer', async () => {
    const wrapper = mountLanding()
    await flushPromises()

    expect(wrapper.find('h1').text()).toContain('buraya yapıştırın')
    for (const id of ['ust', 'dene', 'ozellikler', 'nasil', 'sss']) {
      expect(wrapper.find(`#${id}`).exists()).toBe(true)
    }
    expect(wrapper.findAll('.faq details')).toHaveLength(6)

    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'))
    expect(hrefs).toContain('/login')
    expect(hrefs).toContain('/register')
    expect(hrefs).not.toContain('#giris')

    wrapper.unmount()
  })

  it('kök sınıfları ekler, temayı saklar ve çıkarken temizler', async () => {
    const html = document.documentElement
    const wrapper = mountLanding()
    await flushPromises()
    expect(html.classList.contains('fs-landing')).toBe(true)
    expect(html.classList.contains('fs-landing-light')).toBe(false)

    const toggle = wrapper.find('button.thm')
    expect(toggle.attributes('aria-label')).toBe('Açık temaya geç')
    await toggle.trigger('click')
    expect(html.classList.contains('fs-landing-light')).toBe(true)
    expect(localStorage.getItem('fs_theme')).toBe('light')
    expect(html.classList.contains('fs-theme-light')).toBe(true)
    expect(toggle.attributes('aria-label')).toBe('Koyu temaya geç')

    wrapper.unmount()
    expect(html.classList.contains('fs-landing')).toBe(false)
    expect(html.classList.contains('fs-landing-light')).toBe(false)
    expect(html.classList.contains('fs-theme-light')).toBe(true)
  })

  it('deneme modülü adımları yürütüp seçili örneğin sonucunu gösterir', async () => {
    vi.useFakeTimers()
    const wrapper = mountLanding()
    await flushPromises()

    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs).toHaveLength(TRY_SAMPLES.length)
    expect(wrapper.find('.rs').exists()).toBe(false)

    await tabs[3].trigger('click')
    expect(tabs[3].attributes('aria-selected')).toBe('true')
    expect(wrapper.find('.try-msg').text()).toBe(TRY_SAMPLES[3].text)

    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()

    const result = wrapper.find('.rs')
    expect(result.classes()).toContain('rs-low')
    expect(result.text()).toContain('Mesaj Türü: Normal')
    expect(result.text()).toContain('Düşük Risk')
    // Aile mesajında link ve bildirim adımı çalışmaz
    const notes = wrapper.findAll('.pipe li span').map((span) => span.text())
    expect(notes.filter((note) => note === 'gerekmedi')).toHaveLength(2)

    wrapper.unmount()
  })
})

describe('highlightSegments', () => {
  it('tetikleyici ifadeleri büyük küçük harfe bakmadan işaretler', () => {
    const segments = highlightSegments('Acil! Şifrenizi giriniz.', [
      { term: 'şifrenizi' },
      { term: 'acil' },
    ])
    expect(segments).toEqual([
      { text: 'Acil', hit: true },
      { text: '! ', hit: false },
      { text: 'Şifrenizi', hit: true },
      { text: ' giriniz.', hit: false },
    ])
  })

  it('tetikleyici yoksa metni tek parça döndürür', () => {
    expect(highlightSegments('Akşam çaya bekleriz.', [])).toEqual([
      { text: 'Akşam çaya bekleriz.', hit: false },
    ])
  })
})

describe('Tanıtım sayfası, azaltılmış hareket', () => {
  let originalMatchMedia

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    originalMatchMedia = window.matchMedia
    window.matchMedia = (query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    document.body.innerHTML = ''
  })

  it('başlığı bölmeden bırakır ve içeriği görünür kılar', async () => {
    const wrapper = mountLanding()
    await flushPromises()

    expect(wrapper.find('.hero h1 .cw').exists()).toBe(false)
    expect(wrapper.find('.hero h1').text()).toContain('Tıklamadan önce')
    expect(wrapper.find('.nav').classes()).toContain('brandon')
    expect(wrapper.find('.stage').classes()).toContain('live')
    expect(wrapper.findAll('.rv').every((el) => el.classes().includes('in'))).toBe(true)

    wrapper.unmount()
  })
})
