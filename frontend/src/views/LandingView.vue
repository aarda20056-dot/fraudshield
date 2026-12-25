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
import { THEME_META_COLORS } from '@/assets/tokens/palette.js'
import { applyThemeMode, readStoredTheme, useAppTheme } from '@/composables/useAppTheme.js'

const root = ref(null)
const { isLight, toggleTheme: toggleAppTheme } = useAppTheme()
const html = document.documentElement
let themeMeta = null
let createdMeta = false
let previousThemeColor = null
let stopMotion = null

function syncThemeMeta() {
  if (themeMeta) {
    themeMeta.content = isLight.value ? THEME_META_COLORS.light : THEME_META_COLORS.dark
  }
}

function toggleTheme() {
  toggleAppTheme()
  html.classList.toggle('fs-landing-light', isLight.value)
  syncThemeMeta()
  // Ölçüye bağlı efektler (hero ışığı, kaydırma hesapları) yeni temayla yeniden hesaplansın
  window.dispatchEvent(new Event('resize'))
}

// Kök sınıflar ilk boyamadan önce eklenir; yoksa sayfa bir an farklı zeminle görünür.
html.classList.add('fs-landing')
applyThemeMode(readStoredTheme())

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
  syncThemeMeta()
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
    <LandingNav :light="isLight" @toggle-theme="toggleTheme" />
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
