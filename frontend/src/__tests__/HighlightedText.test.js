import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestVuetify } from './setup.js'
import HighlightedText from '@/components/HighlightedText.vue'

describe('HighlightedText', () => {
  const vuetify = createTestVuetify()

  it('merges overlapping trigger ranges and handles Turkish case mapping', () => {
    const wrapper = mount(HighlightedText, {
      props: {
        text: 'İSTANBUL şubesi acil ŞİFRENİZİ istiyor.',
        triggers: [
          { term: 'istanbul', category: 'institution-impersonation' },
          { term: 'şifrenizi', category: 'credential-request' },
          { term: 'şifre', category: 'credential-request' },
        ],
      },
      global: { plugins: [vuetify] },
    })

    const marks = wrapper.findAll('mark')
    expect(marks.length).toBe(2)
    expect(marks[0].text()).toContain('İSTANBUL')
    expect(marks[1].text()).toContain('ŞİFRENİZİ')
  })

  it('escapes embedded script tags safely without rendering raw script nodes', () => {
    const wrapper = mount(HighlightedText, {
      props: {
        text: '<script>window.__evil=1</script> Hesabınız askıya alındı.',
        triggers: [{ term: 'askıya', category: 'urgency' }],
      },
      global: { plugins: [vuetify] },
    })

    expect(wrapper.find('script').exists()).toBe(false)
    expect(wrapper.text()).toContain('<script>window.__evil=1</script>')
    expect(wrapper.findAll('mark').length).toBe(1)
  })
})
