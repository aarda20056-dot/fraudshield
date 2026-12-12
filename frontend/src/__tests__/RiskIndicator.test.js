import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestVuetify } from './setup.js'
import RiskIndicator from '@/components/RiskIndicator.vue'
import tr from '@/locales/tr.js'

describe('RiskIndicator', () => {
  const vuetify = createTestVuetify()

  it('renders low, medium, and high risk levels with Turkish labels and sentences', () => {
    for (const level of ['low', 'medium', 'high']) {
      const wrapper = mount(RiskIndicator, {
        props: { riskLevel: level, riskScore: 50 },
        global: { plugins: [vuetify] },
      })
      expect(wrapper.text()).toContain(tr.riskLevels[level].label)
      expect(wrapper.text()).toContain(tr.riskLevels[level].sentence)
      expect(wrapper.find('output').exists()).toBe(true)
    }
  })

  it('uses riskLevel verbatim from props rather than deriving band from riskScore', () => {
    const lowEvenHighScore = mount(RiskIndicator, {
      props: { riskLevel: 'low', riskScore: 95 },
      global: { plugins: [vuetify] },
    })
    expect(lowEvenHighScore.text()).toContain(tr.riskLevels.low.label)
    expect(lowEvenHighScore.text()).toContain('95 / 100')
    expect(lowEvenHighScore.text()).not.toContain(tr.riskLevels.high.label)
  })
})
