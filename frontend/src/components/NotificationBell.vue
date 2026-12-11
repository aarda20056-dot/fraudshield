<script setup>
import { computed, onMounted, onUnmounted } from 'vue'
import { useNotificationsStore } from '@/stores/notifications.js'
import tr from '@/locales/tr.js'

const notificationsStore = useNotificationsStore()

const unreadCount = computed(() => notificationsStore.unreadCount)
const ariaLabel = computed(() =>
  unreadCount.value > 0
    ? `${tr.nav.notifications} (${unreadCount.value} okunmamış)`
    : tr.nav.notifications
)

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
    color="white"
    variant="text"
    class="tap-target"
    :aria-label="ariaLabel"
    data-testid="notification-bell"
  >
    <v-badge
      :model-value="unreadCount > 0"
      :content="unreadCount > 99 ? '99+' : unreadCount"
      color="error"
      offset-x="2"
      offset-y="2"
    >
      <v-icon icon="mdi-bell-outline" />
    </v-badge>
  </v-btn>
</template>
