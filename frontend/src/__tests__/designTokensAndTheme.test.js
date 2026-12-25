import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import { DARK_PALETTE, LIGHT_PALETTE, THEME_NAMES } from '@/assets/tokens/palette.js'
import { vuetifyDefaults, vuetifyThemes } from '@/plugins/vuetify.js'
import {
  THEME_STORAGE_KEY,
  initAppTheme,
  readStoredTheme,
  resetAppThemeForTests,
  useAppTheme,
} from '@/composables/useAppTheme.js'

function srgbToLinear(channel) {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(hex) {
  const clean = hex.replace('#', '')
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA)
  const lumB = relativeLuminance(hexB)
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05)
}

describe('Ortak tema kalıcılığı ve Vuetify eşlemesi (K5-13)', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('fs-theme-light', 'fs-landing', 'fs-landing-light')
    resetAppThemeForTests()
  })

  afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('fs-theme-light', 'fs-landing', 'fs-landing-light')
    resetAppThemeForTests()
  })

  it('varsayılan tema koyu (fraudshieldDark) olarak başlar', () => {
    const vuetify = createVuetify({
      theme: {
        defaultTheme: THEME_NAMES.dark,
        themes: vuetifyThemes,
      },
      defaults: vuetifyDefaults,
    })

    expect(readStoredTheme()).toBe('dark')
    expect(initAppTheme(vuetify)).toBe('dark')
    expect(vuetify.theme.global.name.value).toBe('fraudshieldDark')
    expect(document.documentElement.classList.contains('fs-theme-light')).toBe(false)
  })

  it('tema değişimi fs_theme anahtarına yazılır ve Vuetify ile HTML sınıfını günceller', () => {
    const vuetify = createVuetify({
      theme: {
        defaultTheme: THEME_NAMES.dark,
        themes: vuetifyThemes,
      },
      defaults: vuetifyDefaults,
    })
    initAppTheme(vuetify)

    const { isLight, toggleTheme, setTheme } = useAppTheme()
    toggleTheme()

    expect(isLight.value).toBe(true)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.documentElement.classList.contains('fs-theme-light')).toBe(true)
    expect(vuetify.theme.global.name.value).toBe('fraudshieldLight')

    setTheme('dark')
    expect(isLight.value).toBe(false)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.classList.contains('fs-theme-light')).toBe(false)
    expect(vuetify.theme.global.name.value).toBe('fraudshieldDark')
  })

  it('fs_theme yoksa eski fs_landing_theme anahtarını okur', () => {
    localStorage.setItem('fs_landing_theme', 'light')
    expect(readStoredTheme()).toBe('light')

    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    expect(readStoredTheme()).toBe('dark')
  })

  it('Vuetify varsayılanlarında kart gölgesi kapalıdır ve keskin köşe kullanılır', () => {
    expect(vuetifyDefaults.VCard.elevation).toBe(0)
    expect(vuetifyDefaults.VBtn.elevation).toBe(0)
    expect(vuetifyDefaults.VBtn.minHeight).toBe(48)
    expect(vuetifyDefaults.VCard.rounded).toBe('lg')
    expect(vuetifyDefaults.VBtn.rounded).toBe('sm')
  })
})

describe('WCAG AA kontrast oranları (K5-13)', () => {
  const palettes = [
    ['fraudshieldDark', DARK_PALETTE],
    ['fraudshieldLight', LIGHT_PALETTE],
  ]

  for (const [name, palette] of palettes) {
    it(`${name}: düşük, orta, yüksek risk ve nane vurgu >= 4.5:1 kontrast sağlar`, () => {
      for (const token of ['primary', 'success', 'warning', 'error', 'info']) {
        const fg = palette[token]
        const onColor = palette[`on-${token}`]
        expect(contrastRatio(fg, palette.background)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(fg, palette.surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(onColor, fg)).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrastRatio(palette['on-background'], palette.background)).toBeGreaterThanOrEqual(
        4.5
      )
      expect(contrastRatio(palette['on-surface'], palette.surface)).toBeGreaterThanOrEqual(4.5)
    })
  }
})
