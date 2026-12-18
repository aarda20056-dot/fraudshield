<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import '@/assets/landing/index.css'
import LandingCta from '@/components/landing/LandingCta.vue'
import LandingFaq from '@/components/landing/LandingFaq.vue'
import LandingFeatures from '@/components/landing/LandingFeatures.vue'
import LandingFooter from '@/components/landing/LandingFooter.vue'
import LandingHero from '@/components/landing/LandingHero.vue'
import LandingHowItWorks from '@/components/landing/LandingHowItWorks.vue'
import LandingIcons from '@/components/landing/LandingIcons.vue'
import LandingManifesto from '@/components/landing/LandingManifesto.vue'
import LandingNav from '@/components/landing/LandingNav.vue'
import LandingTryDemo from '@/components/landing/LandingTryDemo.vue'
import { setupLandingMotion } from '@/components/landing/motion/index.js'

const THEME_KEY = 'fs_landing_theme'
const THEME_COLOR = { dark: '#090802', light: '#f8f7f1' }

function readStoredTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'light'
  } catch {
    return false
  }
}

const root = ref(null)
const light = ref(readStoredTheme())
const html = document.documentElement
let themeMeta = null
let createdMeta = false
let previousThemeColor = null
let stopMotion = null

function applyTheme() {
  html.classList.toggle('fs-landing-light', light.value)
  if (themeMeta) themeMeta.content = light.value ? THEME_COLOR.light : THEME_COLOR.dark
}

function toggleTheme() {
  light.value = !light.value
  try {
    localStorage.setItem(THEME_KEY, light.value ? 'light' : 'dark')
  } catch {
    // Depolama kapalıysa seçim yalnız bu ziyaret boyunca geçerli olur
  }
  applyTheme()
  // Ölçüye bağlı efektler (hero ışığı, kaydırma hesapları) yeni temayla yeniden hesaplansın
  window.dispatchEvent(new Event('resize'))
}

// Kök sınıflar ilk boyamadan önce eklenir; yoksa sayfa bir an uygulamanın açık zeminiyle görünür.
html.classList.add('fs-landing')
applyTheme()

onMounted(() => {
  themeMeta = document.querySelector('meta[name="theme-color"]')
  if (themeMeta) {
    previousThemeColor = themeMeta.content
  } else {
    themeMeta = document.createElement('meta')
    themeMeta.name = 'theme-color'
    document.head.append(themeMeta)
    createdMeta = true
  }
  applyTheme()
  stopMotion = setupLandingMotion(root.value)
})

onBeforeUnmount(() => {
  stopMotion?.()
  html.classList.remove('fs-landing', 'fs-landing-light')
  if (createdMeta) themeMeta.remove()
  else if (themeMeta) themeMeta.content = previousThemeColor
})
</script>

<template>
  <div ref="root" class="lp">
    <LandingIcons />
    <LandingNav :light="light" @toggle-theme="toggleTheme" />
    <LandingHero />
    <LandingManifesto />
    <LandingTryDemo />
    <LandingFeatures />
    <LandingHowItWorks />
    <LandingFaq />
    <LandingCta />
    <LandingFooter />
  </div>
</template>
