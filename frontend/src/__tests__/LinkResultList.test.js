import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestVuetify } from './setup.js'
import LinkResultList from '@/components/LinkResultList.vue'
import tr from '@/locales/tr.js'

describe('LinkResultList', () => {
  const vuetify = createTestVuetify()

  it('never labels unknown links as clean and renders all URLs as non-clickable text', () => {
    const wrapper = mount(LinkResultList, {
      props: {
        links: [
          {
            url: 'http://guvenli-giris.example/dogrula',
            verdict: 'malicious',
            source: 'safe_browsing',
          },
          { url: 'https://bilinmeyen.example/test', verdict: 'unknown', source: 'unknown' },
          { url: 'https://resmi.example', verdict: 'clean', source: 'cache' },
        ],
      },
      global: { plugins: [vuetify] },
    })

    expect(wrapper.findAll('a').length).toBe(0)
    expect(wrapper.text()).toContain(tr.verdicts.malicious)
    expect(wrapper.text()).toContain(tr.verdicts.unknown)
    const unknownCard = wrapper.findAll('.v-list-item')[1]
    expect(unknownCard.text()).toContain(tr.verdicts.unknown)
    expect(unknownCard.text()).not.toContain(tr.verdicts.clean)
  })

  it('does not call an address safe only because it is not on a threat list', () => {
    const mountWith = (verdict) =>
      mount(LinkResultList, {
        props: { links: [{ url: 'https://yeni-adres.example', verdict, source: 'safe_browsing' }] },
        global: { plugins: [vuetify] },
      })

    const clean = mountWith('clean')
    expect(clean.find('.v-chip').text()).toContain('Bilinen tehdit yok')
    expect(clean.find('.v-chip').text()).not.toMatch(/güvenli/i)
    expect(clean.find('.v-chip').classes()).not.toContain('text-success')
    expect(clean.find('[data-testid="link-clean-note"]').text()).toBe(tr.linkCleanNote)
    expect(mountWith('malicious').find('[data-testid="link-clean-note"]').exists()).toBe(false)
  })

  it('shows the address rule warning instead of "no known threat"', () => {
    const warning = 'Bahis veya kumar sitesi.'
    const mountWith = (verdict) =>
      mount(LinkResultList, {
        props: {
          links: [{ url: 'https://bahis.example', verdict, source: 'safe_browsing', warning }],
        },
        global: { plugins: [vuetify] },
      })

    const clean = mountWith('clean')
    expect(clean.find('.v-chip').text()).toBe(tr.verdicts.suspicious)
    expect(clean.find('[data-testid="link-warning"]').text()).toBe(warning)
    expect(clean.find('[data-testid="link-clean-note"]').exists()).toBe(false)
    expect(mountWith('malicious').find('.v-chip').text()).toContain(tr.verdicts.malicious)
  })
})
