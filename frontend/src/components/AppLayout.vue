<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useAuthStore } from '@/stores/auth.js'
import { useAnalysisStore } from '@/stores/analysis.js'
import { useHistoryStore } from '@/stores/history.js'
import { useComplaintsStore } from '@/stores/complaints.js'
import { useFamilyStore } from '@/stores/family.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import { useSettingsStore } from '@/stores/settings.js'
import { useAdminStore } from '@/stores/admin.js'
import { useStatsStore } from '@/stores/stats.js'
import ModeIndicator from './ModeIndicator.vue'
import NotificationBell from './NotificationBell.vue'
import tr from '@/locales/tr.js'

const router = useRouter()
const authStore = useAuthStore()
const analysisStore = useAnalysisStore()
const historyStore = useHistoryStore()
const complaintsStore = useComplaintsStore()
const familyStore = useFamilyStore()
const notificationsStore = useNotificationsStore()
const settingsStore = useSettingsStore()
const adminStore = useAdminStore()
const statsStore = useStatsStore()
const { mdAndUp } = useDisplay()

const drawerOpen = ref(false)
const loggingOut = ref(false)

const userNavItems = [
  { title: tr.nav.analyze, icon: 'mdi-shield-search', to: '/analyze' },
  { title: tr.nav.history, icon: 'mdi-history', to: '/history' },
  { title: tr.nav.family, icon: 'mdi-account-group', to: '/family' },
  { title: tr.nav.complaints, icon: 'mdi-file-alert-outline', to: '/complaints' },
  { title: tr.nav.notifications, icon: 'mdi-bell-outline', to: '/notifications' },
  { title: tr.nav.education, icon: 'mdi-book-open-variant', to: '/education' },
  { title: tr.nav.settings, icon: 'mdi-cog-outline', to: '/settings' },
]

const adminNavItems = [
  { title: tr.nav.adminStats, icon: 'mdi-chart-bar', to: '/admin/stats' },
  { title: tr.nav.adminFeedback, icon: 'mdi-comment-check-outline', to: '/admin/feedback' },
  { title: tr.nav.adminSettings, icon: 'mdi-tune-variant', to: '/admin/settings' },
]

const mobilePrimaryItems = computed(() => [
  { title: 'Kontrol', icon: 'mdi-shield-search', to: '/analyze' },
  { title: 'Geçmiş', icon: 'mdi-history', to: '/history' },
  { title: 'Ailem', icon: 'mdi-account-group', to: '/family' },
  { title: 'İhbar', icon: 'mdi-file-alert-outline', to: '/complaints' },
])

async function handleLogout() {
  loggingOut.value = true
  try {
    analysisStore.reset()
    historyStore.reset()
    complaintsStore.reset()
    familyStore.reset()
    notificationsStore.reset()
    settingsStore.reset()
    adminStore.reset()
    statsStore.reset()
    await authStore.logout()
    await router.push('/login')
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <v-app>
    <v-app-bar color="primary" elevation="1">
      <v-app-bar-nav-icon
        v-if="!mdAndUp"
        aria-label="Menüyü aç"
        class="tap-target"
        @click="drawerOpen = !drawerOpen"
      />
      <v-app-bar-title class="font-weight-bold">
        {{ tr.appName }}
      </v-app-bar-title>

      <slot name="topbar" />

      <ModeIndicator class="mr-2" />

      <NotificationBell v-if="authStore.isAuthenticated" class="mr-1" />

      <div v-if="authStore.isAuthenticated" class="d-flex align-center ga-2 mr-2">
        <span v-if="mdAndUp" class="text-body-2 font-weight-medium">
          {{ authStore.user?.fullName }}
        </span>
        <v-btn
          variant="outlined"
          color="white"
          :icon="!mdAndUp"
          :aria-label="tr.nav.logout"
          class="tap-target"
          :loading="loggingOut"
          @click="handleLogout"
        >
          <v-icon icon="mdi-logout" :start="mdAndUp" aria-hidden="true" />
          <span v-if="mdAndUp">{{ tr.nav.logout }}</span>
        </v-btn>
      </div>
    </v-app-bar>

    <v-navigation-drawer
      :model-value="mdAndUp ? true : drawerOpen"
      :permanent="mdAndUp"
      :temporary="!mdAndUp"
      width="260"
      @update:model-value="drawerOpen = $event"
    >
      <v-list nav density="comfortable" class="py-3">
        <v-list-item
          v-for="item in userNavItems"
          :key="item.to"
          :to="item.to"
          :prepend-icon="item.icon"
          :title="item.title"
          min-height="48"
          rounded="lg"
          class="mb-1"
          @click="!mdAndUp && (drawerOpen = false)"
        />

        <template v-if="authStore.isAdmin">
          <v-divider class="my-3" />
          <v-list-subheader class="text-body-2 font-weight-bold text-primary">
            Yönetici
          </v-list-subheader>
          <v-list-item
            v-for="item in adminNavItems"
            :key="item.to"
            :to="item.to"
            :prepend-icon="item.icon"
            :title="item.title"
            min-height="48"
            rounded="lg"
            class="mb-1"
            @click="!mdAndUp && (drawerOpen = false)"
          />
        </template>
      </v-list>
    </v-navigation-drawer>

    <v-main>
      <v-container class="py-6 px-4 px-md-8" style="max-width: 1120px">
        <slot />
      </v-container>
    </v-main>

    <v-bottom-navigation v-if="!mdAndUp && authStore.isAuthenticated" grow height="64">
      <v-btn
        v-for="item in mobilePrimaryItems"
        :key="item.to"
        :to="item.to"
        min-height="48"
        min-width="0"
        class="px-1"
        style="font-size: 0.72rem"
      >
        <v-icon :icon="item.icon" />
        <span>{{ item.title }}</span>
      </v-btn>
      <v-btn
        min-height="48"
        min-width="0"
        class="px-1"
        style="font-size: 0.72rem"
        @click="drawerOpen = true"
      >
        <v-icon icon="mdi-menu" />
        <span>Diğer</span>
      </v-btn>
    </v-bottom-navigation>
  </v-app>
</template>
