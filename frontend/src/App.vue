<script setup>
import { useAuthStore } from '@/stores/auth.js'
import AppLayout from '@/components/AppLayout.vue'
import tr from '@/locales/tr.js'

const authStore = useAuthStore()
</script>

<template>
  <AppLayout v-if="authStore.isAuthenticated">
    <RouterView />
  </AppLayout>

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
