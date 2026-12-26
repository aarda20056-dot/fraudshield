<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useNotificationsStore } from '@/stores/notifications.js'
import tr from '@/locales/tr.js'

const notificationsStore = useNotificationsStore()

const unreadCount = computed(() => notificationsStore.unreadCount)
const ariaLabel = computed(() =>
  unreadCount.value > 0
    ? `${tr.nav.notifications} (${unreadCount.value} okunmamış)`
    : tr.nav.notifications
)

// Yeni bildirim gelince zil bir kez sallanır.
const swinging = ref(false)
watch(unreadCount, (now, before) => {
  if (now > before) swinging.value = true
})

onMounted(() => {
  notificationsStore.startPolling()
})

onUnmounted(() => {
  notificationsStore.stopPolling()
})
</script>

<template>
  <v-btn
    to="/notifications"
    icon
    variant="text"
    class="tap-target fs-bell-btn"
    :aria-label="ariaLabel"
    data-testid="notification-bell"
  >
    <v-badge
      :model-value="unreadCount > 0"
      :content="unreadCount > 99 ? '99+' : unreadCount"
      color="error"
      offset-x="-3"
      offset-y="-3"
    >
      <v-icon
        icon="mdi-bell-outline"
        size="22"
        :class="{ 'fs-bell-swing': swinging }"
        @animationend="swinging = false"
      />
    </v-badge>
  </v-btn>
</template>

<style scoped>
.fs-bell-btn {
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  color: var(--ink) !important;
  overflow: visible;
  contain: none;
  border-radius: var(--r-md);
  box-shadow: var(--ring);
}

.fs-bell-btn:hover {
  background: var(--navy-soft) !important;
  box-shadow: var(--ring-3);
}
</style>
