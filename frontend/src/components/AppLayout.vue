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
import BrandMark from './BrandMark.vue'
import ThemeToggle from './ThemeToggle.vue'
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

function toggleLargeText() {
  settingsStore.setLargeText(!settingsStore.largeText)
}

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
    <v-app-bar color="background" elevation="0" class="fs-topbar px-1 px-sm-3">
      <v-app-bar-nav-icon
        v-if="!mdAndUp"
        aria-label="Menüyü aç"
        class="tap-target fs-topbar-icon-btn"
        @click="drawerOpen = !drawerOpen"
      />
      <BrandMark to="/analyze" class="mr-1 mr-sm-2" />

      <v-spacer />

      <slot name="topbar" />

      <div class="d-flex align-center ga-1 ga-sm-2 flex-nowrap">
        <ModeIndicator />

        <NotificationBell v-if="authStore.isAuthenticated" />

        <button
          type="button"
          class="fs-font-btn d-none d-sm-inline-grid tap-target"
          :class="{ 'fs-font-btn--active': settingsStore.largeText }"
          :aria-pressed="settingsStore.largeText"
          aria-label="Daha büyük yazı"
          title="Daha büyük yazı"
          data-testid="large-text-toggle"
          @click="toggleLargeText"
        >
          <v-icon icon="mdi-format-size" size="20" aria-hidden="true" />
        </button>

        <ThemeToggle />

        <template v-if="authStore.isAuthenticated">
          <span
            v-if="mdAndUp"
            class="text-body-2 font-weight-medium ml-1 mr-1"
            style="color: var(--ink-2)"
          >
            {{ authStore.user?.fullName }}
          </span>
          <v-btn
            variant="outlined"
            :icon="!mdAndUp"
            :aria-label="tr.nav.logout"
            class="tap-target fs-logout-btn"
            :loading="loggingOut"
            @click="handleLogout"
          >
            <v-icon icon="mdi-logout" :start="mdAndUp" aria-hidden="true" />
            <span v-if="mdAndUp">{{ tr.nav.logout }}</span>
          </v-btn>
        </template>
      </div>
    </v-app-bar>

    <v-navigation-drawer
      :model-value="mdAndUp ? true : drawerOpen"
      :permanent="mdAndUp"
      :temporary="!mdAndUp"
      width="260"
      class="fs-drawer"
      @update:model-value="drawerOpen = $event"
    >
      <v-list nav density="comfortable" class="py-3 px-2 bg-transparent">
        <div class="fs-nav-label px-3 pt-1 pb-2">Menü</div>
        <v-list-item
          v-for="item in userNavItems"
          :key="item.to"
          :to="item.to"
          :prepend-icon="item.icon"
          :title="item.title"
          min-height="48"
          rounded="sm"
          class="mb-1 fs-nav-item"
          @click="!mdAndUp && (drawerOpen = false)"
        />

        <template v-if="authStore.isAdmin">
          <v-divider class="my-3" style="border-color: var(--rule)" />
          <div class="fs-nav-label px-3 pb-2" data-testid="admin-nav-heading">Yönetici</div>
          <v-list-item
            v-for="item in adminNavItems"
            :key="item.to"
            :to="item.to"
            :prepend-icon="item.icon"
            :title="item.title"
            min-height="48"
            rounded="sm"
            class="mb-1 fs-nav-item"
            @click="!mdAndUp && (drawerOpen = false)"
          />
        </template>

        <div class="d-sm-none mt-3 pt-3" style="border-top: 1px solid var(--rule)">
          <div class="fs-nav-label px-3 pb-2">Görünüm</div>
          <v-list-item
            prepend-icon="mdi-format-size"
            :title="settingsStore.largeText ? 'Daha büyük yazı: Açık' : 'Daha büyük yazı: Kapalı'"
            min-height="48"
            rounded="sm"
            class="fs-nav-item"
            :active="settingsStore.largeText"
            @click="toggleLargeText"
          />
        </div>
      </v-list>
    </v-navigation-drawer>

    <v-main>
      <v-container class="py-6 px-4 px-md-8" style="max-width: 1120px">
        <slot />
      </v-container>
    </v-main>

    <v-bottom-navigation
      v-if="!mdAndUp && authStore.isAuthenticated"
      grow
      height="64"
      class="fs-bottom-nav"
    >
      <v-btn
        v-for="item in mobilePrimaryItems"
        :key="item.to"
        :to="item.to"
        min-height="48"
        min-width="0"
        class="px-1 fs-bottom-btn"
        style="font-size: 0.72rem"
      >
        <v-icon :icon="item.icon" />
        <span>{{ item.title }}</span>
      </v-btn>
      <v-btn
        min-height="48"
        min-width="0"
        class="px-1 fs-bottom-btn"
        style="font-size: 0.72rem"
        @click="drawerOpen = true"
      >
        <v-icon icon="mdi-menu" />
        <span>Diğer</span>
      </v-btn>
    </v-bottom-navigation>
  </v-app>
</template>

<style scoped>
.fs-topbar-icon-btn {
  color: var(--ink) !important;
}

.fs-font-btn {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  flex: none;
  border: 0;
  border-radius: var(--r-md);
  background: transparent;
  color: var(--ink);
  box-shadow: var(--ring);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease-ui),
    box-shadow var(--t-fast) var(--ease-ui),
    color var(--t-fast) var(--ease-ui);
}

.fs-font-btn:hover,
.fs-font-btn--active {
  background: var(--navy-soft);
  color: var(--navy);
  box-shadow: inset 0 0 0 1px var(--navy);
}

.fs-logout-btn {
  color: var(--ink) !important;
  border-color: var(--rule-2) !important;
}

.fs-logout-btn:hover {
  background: var(--navy-soft) !important;
  border-color: var(--navy) !important;
}

.fs-drawer {
  background-color: var(--tint) !important;
  border-right: 1px solid var(--rule) !important;
}

.fs-nav-label {
  font-family: var(--f-mono);
  font-size: var(--fs-1);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-3);
}

.fs-nav-item {
  color: var(--ink-2);
}

.fs-nav-item:hover {
  color: var(--ink);
  background-color: var(--navy-soft);
}

:deep(.fs-nav-item.v-list-item--active) {
  background-color: var(--navy-soft) !important;
  color: var(--navy) !important;
  box-shadow: inset 3px 0 0 0 var(--navy);
}

:deep(.fs-nav-item.v-list-item--active .v-icon) {
  color: var(--navy) !important;
}

.fs-bottom-nav {
  background-color: var(--bg) !important;
  border-top: 1px solid var(--rule) !important;
  box-shadow: none !important;
}

.fs-bottom-btn {
  color: var(--ink-3) !important;
}

:deep(.fs-bottom-btn.v-btn--active) {
  color: var(--navy) !important;
}
</style>
