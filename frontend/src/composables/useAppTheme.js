import { computed, ref } from 'vue'
import { THEME_META_COLORS, THEME_NAMES } from '@/assets/tokens/palette.js'

export const THEME_STORAGE_KEY = 'fs_theme'
const LEGACY_LANDING_THEME_KEY = 'fs_landing_theme'

export function readStoredTheme() {
  if (typeof window === 'undefined') return 'dark'
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
    const legacy = localStorage.getItem(LEGACY_LANDING_THEME_KEY)
    if (legacy === 'light' || legacy === 'dark') return legacy
    return 'dark'
  } catch {
    return 'dark'
  }
}

const themeMode = ref(readStoredTheme())
let registeredVuetifyTheme = null

function syncThemeMeta(mode) {
  if (typeof document === 'undefined') return
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.content = mode === 'light' ? THEME_META_COLORS.light : THEME_META_COLORS.dark
  }
}

function syncVuetifyTheme(mode) {
  if (!registeredVuetifyTheme) return
  const nextName = mode === 'light' ? THEME_NAMES.light : THEME_NAMES.dark
  if (typeof registeredVuetifyTheme.change === 'function') {
    registeredVuetifyTheme.change(nextName)
  } else if (registeredVuetifyTheme.global?.name) {
    registeredVuetifyTheme.global.name.value = nextName
  }
}

export function applyThemeMode(mode) {
  const normalized = mode === 'light' ? 'light' : 'dark'
  themeMode.value = normalized
  if (typeof document !== 'undefined') {
    const html = document.documentElement
    html.classList.toggle('fs-theme-light', normalized === 'light')
    if (html.classList.contains('fs-landing')) {
      html.classList.toggle('fs-landing-light', normalized === 'light')
    }
    syncThemeMeta(normalized)
  }
  syncVuetifyTheme(normalized)
  return normalized
}

export function initAppTheme(vuetifyInstance = null) {
  registeredVuetifyTheme = vuetifyInstance?.theme ?? null
  return applyThemeMode(readStoredTheme())
}

export function setAppTheme(mode) {
  const normalized = applyThemeMode(mode)
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized)
    } catch {
      // Depolama kapalıysa seçim yalnız bu ziyaret boyunca geçerli olur
    }
  }
  return normalized
}

export function resetAppThemeForTests() {
  registeredVuetifyTheme = null
  applyThemeMode(readStoredTheme())
}

export function useAppTheme() {
  const isLight = computed(() => themeMode.value === 'light')
  const isDark = computed(() => themeMode.value === 'dark')

  function setTheme(mode) {
    return setAppTheme(mode)
  }

  function toggleTheme() {
    return setAppTheme(themeMode.value === 'light' ? 'dark' : 'light')
  }

  return {
    mode: themeMode,
    isLight,
    isDark,
    setTheme,
    toggleTheme,
  }
}
