<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.js'
import AppLayout from '@/components/AppLayout.vue'
import tr from '@/locales/tr.js'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

// Tanıtım sayfası gibi "bare" rotalar uygulama kabuğu olmadan çizilir. İlk gezinme çözülene kadar
// route boştur; o arada adres çubuğundaki yola bakılır ki misafir çubuğu bir an görünüp kaybolmasın.
const isBare = computed(() => {
  if (route.matched.length) return Boolean(route.meta.bare)
  return Boolean(router.resolve(window.location.pathname).meta.bare)
})
</script>

<template>
  <AppLayout v-if="authStore.isAuthenticated">
    <RouterView />
  </AppLayout>

  <RouterView v-else-if="isBare" />

  <v-app v-else>
    <v-app-bar color="primary" elevation="1">
      <v-app-bar-title class="font-weight-bold">{{ tr.appName }}</v-app-bar-title>
    </v-app-bar>
    <v-main>
      <v-container class="py-8 px-4" style="max-width: 1120px">
        <RouterView />
      </v-container>
    </v-main>
  </v-app>
</template>
