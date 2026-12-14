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
})
