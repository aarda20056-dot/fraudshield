import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import { createVuetify } from 'vuetify'

export default createVuetify({
  theme: {
    defaultTheme: 'fraudshieldLight',
    themes: {
      fraudshieldLight: {
        dark: false,
        colors: {
          background: '#F8FAFC',
          surface: '#FFFFFF',
          primary: '#1E3A5F',
          'primary-darken-1': '#152943',
          secondary: '#334155',
          success: '#15803D',
          warning: '#FACC15',
          error: '#B91C1C',
          info: '#1D4ED8',
          'on-background': '#0F172A',
          'on-surface': '#0F172A',
          'on-primary': '#FFFFFF',
          'on-secondary': '#FFFFFF',
          'on-success': '#FFFFFF',
          'on-warning': '#1E293B',
          'on-error': '#FFFFFF',
          'on-info': '#FFFFFF',
        },
      },
    },
  },
  defaults: {
    VBtn: {
      minHeight: 48,
      rounded: 'lg',
    },
    VTextField: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VTextarea: {
      variant: 'outlined',
      color: 'primary',
    },
    VSelect: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VCard: {
      rounded: 'lg',
      elevation: 1,
    },
  },
})
