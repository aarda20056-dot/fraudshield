import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import { createVuetify } from 'vuetify'
import { DARK_PALETTE, LIGHT_PALETTE, THEME_NAMES } from '@/assets/tokens/palette.js'
import { readStoredTheme } from '@/composables/useAppTheme.js'

export const vuetifyThemes = {
  [THEME_NAMES.dark]: {
    dark: true,
    colors: DARK_PALETTE,
    variables: {
      'border-color': '#f5f5f5',
      'border-opacity': 0.1,
    },
  },
  [THEME_NAMES.light]: {
    dark: false,
    colors: LIGHT_PALETTE,
    variables: {
      'border-color': '#090802',
      'border-opacity': 0.11,
    },
  },
}

export const vuetifyDefaults = {
  VBtn: {
    minHeight: 48,
    rounded: 'sm',
    elevation: 0,
  },
  VTextField: {
    variant: 'outlined',
    density: 'comfortable',
    color: 'primary',
    rounded: 'sm',
  },
  VTextarea: {
    variant: 'outlined',
    color: 'primary',
    rounded: 'sm',
  },
  VSelect: {
    variant: 'outlined',
    density: 'comfortable',
    color: 'primary',
    rounded: 'sm',
  },
  VCard: {
    rounded: 'lg',
    elevation: 0,
    variant: 'flat',
  },
  VChip: {
    rounded: 'sm',
  },
  VAppBar: {
    elevation: 0,
  },
  VDialog: {
    scrim: 'rgba(9, 8, 2, 0.72)',
  },
}

export default createVuetify({
  theme: {
    defaultTheme: readStoredTheme() === 'light' ? THEME_NAMES.light : THEME_NAMES.dark,
    themes: vuetifyThemes,
  },
  defaults: vuetifyDefaults,
})
