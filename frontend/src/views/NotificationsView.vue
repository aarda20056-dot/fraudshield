<script setup>
import { computed, onMounted, ref } from 'vue'
import { useNotificationsStore } from '@/stores/notifications.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const notificationsStore = useNotificationsStore()
const actionError = ref(null)
const lastFailedAction = ref(null)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(notificationsStore.total / notificationsStore.limit))
)

function eventIcon(eventType) {
  if (eventType === 'HIGH_RISK_DETECTED') return 'mdi-shield-alert'
  if (eventType === 'COMPLAINT_STATUS_CHANGED') return 'mdi-file-document-check-outline'
  if (eventType === 'FAMILY_INVITE') return 'mdi-account-group'
  return 'mdi-bell-outline'
}

function eventColor(eventType) {
  if (eventType === 'HIGH_RISK_DETECTED') return 'error'
  if (eventType === 'COMPLAINT_STATUS_CHANGED') return 'primary'
  return 'secondary'
}

function targetRoute(item) {
  if (item.eventType === 'HIGH_RISK_DETECTED') return '/family'
  if (item.eventType === 'FAMILY_INVITE') return '/family'
  if (item.eventType === 'COMPLAINT_STATUS_CHANGED') {
    return item.payload?.complaintId ? `/complaints/${item.payload.complaintId}` : '/complaints'
  }
  return '/notifications'
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

async function handleMarkRead(id) {
  actionError.value = null
  lastFailedAction.value = null
  try {
    await notificationsStore.markRead(id)
  } catch (err) {
    lastFailedAction.value = { type: 'markRead', id }
    actionError.value = err
  }
}

async function handleMarkAllRead() {
  actionError.value = null
  lastFailedAction.value = null
  try {
    await notificationsStore.markAllRead()
  } catch (err) {
    lastFailedAction.value = { type: 'markAll' }
    actionError.value = err
  }
}

async function retryLastAction() {
  const action = lastFailedAction.value
  if (!action) {
    actionError.value = null
    return
  }
  if (action.type === 'markRead') {
    await handleMarkRead(action.id)
  } else {
    await handleMarkAllRead()
  }
}

onMounted(() => {
  notificationsStore.fetchList(1)
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.notifications"
      subtitle="Yüksek riskli aile uyarıları ve ihbar durumu güncellemeleri."
    >
      <template #actions>
        <v-btn
          color="primary"
          variant="outlined"
          class="tap-target"
          prepend-icon="mdi-check-all"
          :disabled="notificationsStore.unreadCount === 0"
          :loading="notificationsStore.markingAll"
          @click="handleMarkAllRead"
        >
          {{ tr.buttons.markAllRead }}
        </v-btn>
      </template>
    </PageHeader>

    <ErrorBox
      v-if="actionError"
      :message="actionError.message"
      :request-id="actionError.requestId"
      @retry="retryLastAction"
    />

    <v-skeleton-loader
      v-if="notificationsStore.loading && notificationsStore.items.length === 0"
      type="list-item-two-line@3"
      class="mb-4"
    />

    <ErrorBox
      v-if="notificationsStore.error"
      :message="notificationsStore.error.message"
      :request-id="notificationsStore.error.requestId"
      @retry="notificationsStore.fetchList(notificationsStore.page)"
    />

    <EmptyState
      v-else-if="!notificationsStore.loading && notificationsStore.items.length === 0"
      icon="mdi-bell-sleep-outline"
      title="Henüz bildiriminiz yok"
      description="Yeni bir yüksek risk uyarısı, aile daveti veya ihbar güncellemesi olduğunda burada görüntülenecek."
      action-label="Mesaj Kontrol Et"
      action-to="/analyze"
    />

    <div v-else class="d-flex flex-column ga-3">
      <v-card
        v-for="item in notificationsStore.items"
        :key="item.id"
        class="fs-surface-card pa-4"
        :style="
          item.readAt === null
            ? 'background-color: var(--navy-soft) !important; box-shadow: inset 3px 0 0 0 var(--navy), var(--ring) !important;'
            : ''
        "
      >
        <div class="d-flex flex-column flex-md-row align-start justify-space-between ga-3">
          <div class="d-flex align-start ga-3 flex-grow-1 notification-main">
            <v-avatar
              :color="eventColor(item.eventType)"
              variant="tonal"
              rounded="sm"
              size="44"
              class="mt-1"
            >
              <v-icon :icon="eventIcon(item.eventType)" aria-hidden="true" />
            </v-avatar>
            <div class="flex-grow-1 notification-copy">
              <div class="d-flex flex-wrap align-center ga-2 mb-1">
                <span class="fs-mono-label">
                  {{ tr.eventTypes[item.eventType] || item.eventType }}
                </span>
                <v-chip
                  v-if="item.readAt === null"
                  color="error"
                  variant="tonal"
                  rounded="sm"
                  size="x-small"
                  class="font-weight-bold font-mono"
                >
                  Yeni
                </v-chip>
                <span class="font-mono text-body-2 fs-muted">
                  • {{ formatDate(item.createdAt) }}
                </span>
              </div>
              <h2
                class="text-subtitle-1 font-weight-bold mb-1 notification-title"
                style="color: var(--ink)"
              >
                {{ item.title }}
              </h2>
              <p class="text-body-1 mb-0 notification-body" style="color: var(--ink-2)">
                {{ item.body }}
              </p>
            </div>
          </div>

          <div
            class="d-flex flex-wrap align-center ga-2 align-self-end align-self-md-center notification-actions"
          >
            <v-btn
              :to="targetRoute(item)"
              variant="outlined"
              color="primary"
              rounded="sm"
              class="tap-target"
              append-icon="mdi-arrow-right"
            >
              İncele
            </v-btn>
            <v-btn
              v-if="item.readAt === null"
              variant="flat"
              color="primary"
              rounded="sm"
              class="tap-target"
              prepend-icon="mdi-check"
              :loading="notificationsStore.markingId === item.id"
              @click="handleMarkRead(item.id)"
            >
              Okundu işaretle
            </v-btn>
          </div>
        </div>
      </v-card>

      <div v-if="totalPages > 1" class="d-flex justify-center mt-2">
        <v-pagination
          :model-value="notificationsStore.page"
          :length="totalPages"
          :total-visible="5"
          @update:model-value="notificationsStore.fetchList"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.notification-main,
.notification-copy {
  min-width: 0;
  max-width: 100%;
}

.notification-title,
.notification-body {
  overflow-wrap: anywhere;
  word-break: break-word;
}

.notification-actions {
  flex-shrink: 0;
}
</style>
