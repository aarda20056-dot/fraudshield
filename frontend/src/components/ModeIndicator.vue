<script setup>
import { computed, onMounted, onUnmounted } from 'vue'
import { useDisplay } from 'vuetify'
import { useHealthStore } from '@/stores/health.js'
import tr from '@/locales/tr.js'

defineProps({ compact: { type: Boolean, default: false } })

const healthStore = useHealthStore()
const { mdAndUp } = useDisplay()

const SERVICE_LABELS = [
  { key: 'mongo', label: tr.modes.services.mongo },
  { key: 'mlService', label: tr.modes.services.mlService },
  { key: 'linkCheck', label: tr.modes.services.linkCheck },
  { key: 'notification', label: tr.modes.services.notification },
  { key: 'complaintSoap', label: tr.modes.services.complaintSoap },
]

const indicatorMeta = computed(() => {
  if (healthStore.overallState === 'unreachable') {
    return {
      color: 'error',
      icon: 'mdi-cloud-off-outline',
      text: tr.modes.warnings.gatewayUnreachable,
    }
  }
  if (healthStore.overallState === 'mock') {
    return {
      color: 'warning',
      icon: 'mdi-flask-outline',
      text: tr.modes.warnings.mockMode,
    }
  }
  if (healthStore.overallState === 'degraded') {
    return {
      color: 'warning',
      icon: 'mdi-alert-circle-outline',
      text: tr.modes.states.degraded,
    }
  }
  if (healthStore.overallState === 'partialUnknown') {
    return {
      color: 'secondary',
      icon: 'mdi-information-outline',
      text: tr.modes.states.partialUnknown,
    }
  }
  if (healthStore.overallState === 'live') {
    return {
      color: 'success',
      icon: 'mdi-check-decagram',
      text: tr.modes.states.live,
    }
  }
  return {
    color: 'secondary',
    icon: 'mdi-help-circle-outline',
    text: tr.modes.states.checking,
  }
})

function serviceStatusLabel(val) {
  if (val === 'up') return tr.modes.serviceStatuses.up
  if (val === 'down') return tr.modes.serviceStatuses.down
  return tr.modes.serviceStatuses.unknown
}

function serviceStatusColor(val) {
  if (val === 'up') return 'success'
  if (val === 'down') return 'error'
  return 'secondary'
}

onMounted(() => {
  healthStore.startPolling()
})

onUnmounted(() => {
  healthStore.stopPolling()
})
</script>

<template>
  <v-menu location="bottom end" :close-on-content-click="false">
    <template #activator="{ props }">
      <v-btn
        v-bind="props"
        variant="text"
        size="small"
        rounded="sm"
        class="tap-target fs-mode-btn"
        :class="`fs-mode--${indicatorMeta.color}`"
        :aria-label="`Sistem kipi: ${indicatorMeta.text}`"
        data-testid="mode-indicator"
      >
        <v-icon :icon="indicatorMeta.icon" :start="mdAndUp && !compact" aria-hidden="true" />
        <span v-if="mdAndUp && !compact">{{ indicatorMeta.text }}</span>
      </v-btn>
    </template>

    <v-card min-width="320" max-width="380" class="pa-4 fs-mode-menu">
      <div class="d-flex align-center justify-space-between mb-3">
        <h2 class="fs-mono-label mb-0">Çalışma Kipleri ve Sağlık</h2>
        <v-btn
          size="small"
          variant="text"
          icon="mdi-refresh"
          aria-label="Sağlık durumunu yenile"
          :loading="healthStore.loading"
          @click="healthStore.fetchHealth()"
        />
      </div>

      <v-alert
        v-if="healthStore.unreachable"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-3"
      >
        {{ tr.modes.warnings.gatewayUnreachable }}
      </v-alert>
      <v-alert
        v-else-if="healthStore.isMockModeActive"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-3"
      >
        {{ tr.modes.warnings.mockMode }} — gerçek demo için tüm kipler canlı olmalıdır.
      </v-alert>

      <div class="d-flex flex-column ga-2 text-body-2 mb-3">
        <div class="d-flex justify-space-between ga-2">
          <span style="color: var(--ink-3)">Ön Yüz</span>
          <strong class="font-mono" data-testid="mode-frontend">
            {{ tr.modes.frontendMocks[String(healthStore.isFrontendMock)] }}
          </strong>
        </div>
        <template v-if="!healthStore.unreachable">
          <div class="d-flex justify-space-between ga-2">
            <span style="color: var(--ink-3)">ML Modeli</span>
            <strong class="font-mono" data-testid="mode-ml">
              {{ tr.modes.modelBackend[healthStore.modes.modelBackend] || tr.verdicts.unknown }}
              <span v-if="healthStore.modelVersion">({{ healthStore.modelVersion }})</span>
            </strong>
          </div>
          <div class="d-flex justify-space-between ga-2">
            <span style="color: var(--ink-3)">Link Kontrolü</span>
            <strong class="font-mono" data-testid="mode-link">
              {{
                tr.modes.safeBrowsingMode[healthStore.modes.safeBrowsingMode] || tr.verdicts.unknown
              }}
            </strong>
          </div>
        </template>
      </div>

      <template v-if="!healthStore.unreachable">
        <v-divider class="my-2" style="border-color: var(--rule)" />

        <div class="fs-mono-label mb-2">Bağlı Servisler</div>
        <div class="d-flex flex-column ga-1">
          <div
            v-for="svc in SERVICE_LABELS"
            :key="svc.key"
            class="d-flex align-center justify-space-between py-1 text-body-2"
          >
            <span>{{ svc.label }}</span>
            <v-chip
              size="x-small"
              variant="tonal"
              rounded="sm"
              :color="serviceStatusColor(healthStore.services[svc.key])"
              class="font-weight-medium"
            >
              {{ serviceStatusLabel(healthStore.services[svc.key]) }}
            </v-chip>
          </div>
        </div>
      </template>
    </v-card>
  </v-menu>
</template>

<style scoped>
.fs-mode-btn {
  min-width: 44px;
  min-height: 44px;
  padding-inline: 0.75rem;
  letter-spacing: 0;
  font-size: var(--fs-3);
  font-weight: 500;
  color: var(--ink) !important;
  box-shadow: var(--ring);
}

.fs-mode-btn :deep(.v-icon) {
  color: var(--mode, var(--ink-3));
}

.fs-mode--success {
  --mode: var(--green-700);
}

.fs-mode--warning {
  --mode: var(--amber-700);
  box-shadow: inset 0 0 0 1px var(--amber-line);
}

.fs-mode--error {
  --mode: var(--red-700);
  box-shadow: inset 0 0 0 1px var(--red-line);
}

.fs-mode-menu {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--ring-2), var(--e3);
}
</style>
