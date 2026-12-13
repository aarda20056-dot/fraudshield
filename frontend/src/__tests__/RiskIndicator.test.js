import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestVuetify } from './setup.js'
import RiskIndicator from '@/components/RiskIndicator.vue'
import tr from '@/locales/tr.js'

describe('RiskIndicator', () => {
  const vuetify = createTestVuetify()

  it('renders low, medium, and high risk levels with Turkish labels, sentences, colors, and icons', () => {
    const expectedStyles = {
      low: { color: 'success', bg: 'rgb(220, 252, 231)', icon: 'mdi-shield-check' },
      medium: { color: 'warning', bg: 'rgb(254, 249, 195)', icon: 'mdi-alert' },
      high: { color: 'error', bg: 'rgb(254, 226, 226)', icon: 'mdi-shield-alert' },
    }

    for (const [level, expected] of Object.entries(expectedStyles)) {
      const wrapper = mount(RiskIndicator, {
        props: { riskLevel: level, riskScore: 50 },
        global: { plugins: [vuetify] },
      })
      expect(wrapper.text()).toContain(tr.riskLevels[level].label)
      expect(wrapper.text()).toContain(tr.riskLevels[level].sentence)

      const output = wrapper.find('output')
      expect(output.exists()).toBe(true)
      expect(output.element.style.backgroundColor).toBe(expected.bg)

      const progress = wrapper.findComponent({ name: 'VProgressLinear' })
      expect(progress.props('color')).toBe(expected.color)

      const icon = wrapper.findComponent({ name: 'VIcon' })
      expect(icon.props('icon')).toBe(expected.icon)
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
