<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showcaseMood } from '@/composables/backdrop.js'
import { useAuthStore } from '@/stores/auth.js'
import AppLayout from '@/components/AppLayout.vue'
import BrandMark from '@/components/BrandMark.vue'
import PanelBackdrop from '@/components/PanelBackdrop.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

// Tanıtım sayfası gibi "bare" rotalar uygulama kabuğu olmadan çizilir. İlk gezinme çözülene kadar
// route boştur; o arada adres çubuğundaki yola bakılır ki misafir çubuğu bir an görünüp kaybolmasın.
const isBare = computed(() => {
  if (route.matched.length) return Boolean(route.meta.bare)
  return Boolean(router.resolve(window.location.pathname).meta.bare)
})

const showcaseLevel = computed(() =>
  ['low', 'medium', 'high'].includes(showcaseMood.value) ? showcaseMood.value : ''
)
</script>

<template>
  <AppLayout v-if="authStore.isAuthenticated">
    <RouterView />
  </AppLayout>

  <RouterView v-else-if="isBare" />

  <v-app v-else>
    <v-app-bar color="transparent" elevation="0" height="68" class="fs-topbar px-2 px-sm-4">
      <BrandMark to="/" :compact-mobile="false" />
      <v-spacer />
      <ThemeToggle />
    </v-app-bar>
    <v-main style="position: relative; isolation: isolate">
      <PanelBackdrop :busy="showcaseMood === 'reading'" :level="showcaseLevel" />
      <v-container class="fs-auth-page px-4" style="max-width: 1120px">
        <RouterView />
      </v-container>
    </v-main>
  </v-app>
</template>

<style scoped>
.fs-auth-page {
  padding-block: 2rem;
}

@media (min-width: 961px) and (max-height: 860px) {
  .fs-auth-page {
    padding-block: 1rem 0.5rem;
  }
}
</style>
