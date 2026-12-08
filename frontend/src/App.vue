<script setup>
const navItems = [
  { label: 'Mesaj Kontrol', to: '/analyze' },
  { label: 'Geçmiş', to: '/history' },
  { label: 'Ailem', to: '/family' },
  { label: 'İhbarlarım', to: '/complaints' },
  { label: 'Öğren', to: '/education' },
  { label: 'Giriş', to: '/login' },
]
</script>

<template>
  <v-app>
    <v-app-bar>
      <v-app-bar-title>Dolandırıcılık Kalkanı</v-app-bar-title>
      <v-spacer />
      <v-btn v-for="item in navItems" :key="item.to" :to="item.to" variant="text">
        {{ item.label }}
      </v-btn>
    </v-app-bar>

    <v-main>
      <v-container class="py-6">
        <RouterView />
      </v-container>
    </v-main>
  </v-app>
</template>
