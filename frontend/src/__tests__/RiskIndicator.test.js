import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestVuetify } from './setup.js'
import RiskIndicator from '@/components/RiskIndicator.vue'
import tr from '@/locales/tr.js'

describe('RiskIndicator', () => {
  const vuetify = createTestVuetify()

  it('renders low, medium, and high risk levels with Turkish labels, sentences, colors, and icons', () => {
    const expectedStyles = {
      low: { color: 'success', icon: 'mdi-shield-check' },
      medium: { color: 'warning', icon: 'mdi-alert' },
      high: { color: 'error', icon: 'mdi-shield-alert' },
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
      expect(output.classes()).toContain(`fs-risk--${level}`)
      expect(output.attributes('data-risk-level')).toBe(level)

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
