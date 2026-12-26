<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
import PanelBackdrop from './PanelBackdrop.vue'
import tr from '@/locales/tr.js'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const analysisStore = useAnalysisStore()
const historyStore = useHistoryStore()
const complaintsStore = useComplaintsStore()
const familyStore = useFamilyStore()
const notificationsStore = useNotificationsStore()
const settingsStore = useSettingsStore()
const adminStore = useAdminStore()
const statsStore = useStatsStore()
const { width } = useDisplay()

// Büyük yazı kipinde aynı menü daha çok yer ister; eşikler yazı boyuna göre ölçülür.
const room = computed(() => width.value / (settingsStore.largeText ? 21 / 18 : 1))
const hasTopNav = computed(() => room.value >= 960)
const isRoomy = computed(() => room.value >= 1240)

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

// Bildirimler üst çubuktaki zilde olduğu için geniş ekranda menüde yinelenmez.
const topNavItems = userNavItems.filter((item) => item.to !== '/notifications')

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

const isAdminRoute = computed(() => route.path.startsWith('/admin'))

const isAnalyze = computed(() => route.path === '/analyze')
const outcomeLevel = computed(() => (isAnalyze.value && analysisStore.result?.riskLevel) || '')

const buddyMood = computed(() =>
  isAnalyze.value && analysisStore.loading ? 'reading' : outcomeLevel.value || 'idle'
)

// Etkin sayfanın altındaki çizgi, menüde bir öğeden diğerine kayar.
const nav = ref(null)
const marker = ref({ x: 0, width: 0 })
let navResize

async function placeMarker() {
  await nextTick()
  const link = nav.value?.querySelector('.router-link-active')
  marker.value = link
    ? { x: link.offsetLeft, width: link.offsetWidth }
    : { x: marker.value.x, width: 0 }
}

watch(() => route.path, placeMarker)
watch(nav, (el, previous) => {
  if (previous) navResize?.unobserve(previous)
  if (el) navResize?.observe(el)
})
onMounted(() => {
  navResize = new ResizeObserver(placeMarker)
  if (nav.value) navResize.observe(nav.value)
  void placeMarker()
})
onBeforeUnmount(() => navResize?.disconnect())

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
    <v-app-bar color="transparent" elevation="0" height="68" class="fs-topbar">
      <div class="fs-bar">
        <v-app-bar-nav-icon
          v-if="!hasTopNav"
          aria-label="Menüyü aç"
          class="tap-target fs-topbar-icon-btn"
          @click="drawerOpen = !drawerOpen"
        />
        <BrandMark to="/analyze" :compact="hasTopNav && !isRoomy" :mood="buddyMood" />

        <nav v-if="hasTopNav" ref="nav" class="fs-topnav" aria-label="Ana menü">
          <RouterLink
            v-for="item in topNavItems"
            :key="item.to"
            :to="item.to"
            class="fs-topnav-link"
          >
            {{ item.title }}
          </RouterLink>

          <v-menu v-if="authStore.isAdmin" location="bottom" offset="10">
            <template #activator="{ props: menuProps }">
              <button
                type="button"
                class="fs-topnav-link"
                :class="{ 'router-link-active': isAdminRoute }"
                v-bind="menuProps"
              >
                <span data-testid="admin-nav-heading">Yönetici</span>
                <v-icon icon="mdi-chevron-down" size="18" aria-hidden="true" />
              </button>
            </template>
            <v-list nav class="fs-menu-list">
              <v-list-item
                v-for="item in adminNavItems"
                :key="item.to"
                :to="item.to"
                :prepend-icon="item.icon"
                :title="item.title"
                min-height="48"
                rounded="sm"
                class="fs-nav-item"
              />
            </v-list>
          </v-menu>

          <i
            class="fs-topnav-marker"
            aria-hidden="true"
            :style="{ transform: `translateX(${marker.x}px) scaleX(${marker.width})` }"
          />
        </nav>

        <slot name="topbar" />

        <div class="fs-bar-actions">
          <ModeIndicator :compact="!isRoomy" />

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

          <button
            v-if="authStore.isAuthenticated"
            type="button"
            class="fs-font-btn tap-target"
            :aria-label="tr.nav.logout"
            :title="`${authStore.user?.fullName || ''} · ${tr.nav.logout}`"
            :disabled="loggingOut"
            data-testid="logout-button"
            @click="handleLogout"
          >
            <v-icon icon="mdi-logout" size="20" aria-hidden="true" />
          </button>
        </div>
      </div>
    </v-app-bar>

    <v-navigation-drawer
      v-if="!hasTopNav"
      v-model="drawerOpen"
      temporary
      width="288"
      class="fs-drawer"
    >
      <v-list nav density="comfortable" class="py-3 px-2 bg-transparent">
        <div v-if="authStore.user" class="fs-drawer-user">{{ authStore.user.fullName }}</div>
        <v-list-item
          v-for="item in userNavItems"
          :key="item.to"
          :to="item.to"
          :prepend-icon="item.icon"
          :title="item.title"
          min-height="48"
          rounded="sm"
          class="mb-1 fs-nav-item"
          @click="drawerOpen = false"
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
            @click="drawerOpen = false"
          />
        </template>

        <div class="d-sm-none mt-3 pt-3" style="border-top: 1px solid var(--rule)">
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

    <v-main class="fs-main">
      <PanelBackdrop
        :side="!isAnalyze"
        :busy="isAnalyze && analysisStore.loading"
        :level="outcomeLevel"
      />
      <v-container class="fs-page">
        <slot />
      </v-container>
    </v-main>

    <v-bottom-navigation
      v-if="!hasTopNav && authStore.isAuthenticated"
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
.fs-bar {
  display: flex;
  align-items: center;
  gap: clamp(0.5rem, 1.6vw, 1.6rem);
  width: 100%;
  max-width: 1320px;
  margin-inline: auto;
  padding-inline: clamp(0.5rem, 2.4vw, 2rem);
}

.fs-bar-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-left: auto;
}

.fs-topbar-icon-btn {
  color: var(--ink) !important;
  margin: 0;
}

.fs-topnav {
  position: relative;
  display: flex;
  align-items: stretch;
  align-self: stretch;
  gap: clamp(0.9rem, 1.6vw, 1.5rem);
}

.fs-topnav-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  min-height: 68px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-2);
  font: 400 var(--fs-3) / 1 var(--f-display);
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--t-fast) var(--ease-ui);
}

.fs-topnav-link:hover {
  color: var(--navy);
}

.fs-topnav-marker {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 1px;
  height: 2px;
  background: var(--navy);
  transform-origin: left;
  transition: transform 0.45s var(--ease);
}

.fs-topnav-link.router-link-active {
  color: var(--ink);
  font-weight: 500;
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

.fs-font-btn:hover {
  background: var(--navy-soft);
  box-shadow: var(--ring-3);
}

.fs-font-btn--active {
  background: var(--navy-soft);
  color: var(--navy);
  box-shadow: inset 0 0 0 1px var(--navy);
}

.fs-font-btn:disabled {
  opacity: 0.5;
  cursor: progress;
}

.fs-drawer {
  background-color: var(--tint) !important;
  border-right: 1px solid var(--rule) !important;
}

.fs-drawer-user {
  padding: 0.4rem 0.75rem 1rem;
  font: 400 var(--fs-8) / 1.3 var(--f-display);
  letter-spacing: -0.02em;
  color: var(--ink);
}

.fs-menu-list {
  background: var(--surface) !important;
  box-shadow: var(--ring-2), var(--e3) !important;
  border-radius: var(--r-xl) !important;
}

.fs-nav-label {
  font-size: var(--fs-3);
  color: var(--ink-3);
}

.fs-nav-item {
  color: var(--ink-2);
}

.fs-nav-item:hover {
  color: var(--ink);
  background-color: var(--navy-soft);
}

.fs-nav-item.v-list-item--active {
  background-color: var(--navy-soft) !important;
  color: var(--navy) !important;
}

.fs-main {
  position: relative;
  isolation: isolate;
}

.fs-page {
  max-width: 1240px;
  padding: clamp(1.5rem, 3.4vw, 2.75rem) clamp(1rem, 2.6vw, 2rem) 4rem;
}

/* alçak ekran (dizüstü): sayfa kaydırmadan sığsın */
@media (min-width: 961px) and (max-height: 860px) {
  .fs-page {
    padding-block: 1.25rem 1.5rem;
  }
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
