import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import vuetify from './plugins/vuetify'
import { initAppTheme } from './composables/useAppTheme.js'
import './assets/tokens/index.css'
import './assets/theme.css'
import './assets/motion.css'

if (typeof window !== 'undefined' && localStorage.getItem('fs_large_text') === 'true') {
  document.documentElement.classList.add('large-text')
}

async function enableMocking() {
  if (import.meta.env.VITE_USE_MOCKS !== 'true') {
    return
  }
  const { worker } = await import('./mocks/browser.js')
  await worker.start({ onUnhandledRequest: 'bypass' })
}

await enableMocking()

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.use(vuetify)
initAppTheme(vuetify)
app.mount('#app')
