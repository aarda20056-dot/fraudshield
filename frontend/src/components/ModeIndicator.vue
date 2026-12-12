<script setup>
import { computed, onMounted, onUnmounted } from 'vue'
import { useDisplay } from 'vuetify'
import { useHealthStore } from '@/stores/health.js'
import tr from '@/locales/tr.js'

const healthStore = useHealthStore()
const { mdAndUp } = useDisplay()

const SERVICE_LABELS = [
  { key: 'mongo', label: 'MongoDB' },
  { key: 'mlService', label: 'ML Servisi (gRPC)' },
  { key: 'linkCheck', label: 'Link Kontrol' },
  { key: 'notification', label: 'Bildirim Servisi' },
  { key: 'complaintSoap', label: 'Kurum SOAP Servisi' },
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
      text: 'Kısmi erişim',
    }
  }
  if (healthStore.overallState === 'live') {
    return {
      color: 'success',
      icon: 'mdi-check-decagram',
      text: 'Canlı kip',
    }
  }
  return {
    color: 'secondary',
    icon: 'mdi-help-circle-outline',
    text: 'Kip kontrol ediliyor',
  }
})

function serviceStatusLabel(val) {
  if (val === 'up') return 'Çalışıyor'
  if (val === 'down') return 'Kapalı'
  return 'Bilinmiyor'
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
        variant="flat"
        :color="indicatorMeta.color"
        size="small"
        rounded="pill"
        class="tap-target px-3 font-weight-bold"
        :aria-label="`Sistem kipi: ${indicatorMeta.text}`"
        data-testid="mode-indicator"
      >
        <v-icon :icon="indicatorMeta.icon" :start="mdAndUp" aria-hidden="true" />
        <span v-if="mdAndUp">{{ indicatorMeta.text }}</span>
      </v-btn>
    </template>

    <v-card min-width="320" max-width="380" class="pa-4">
      <div class="d-flex align-center justify-space-between mb-3">
        <h2 class="text-subtitle-1 font-weight-bold mb-0">Çalışma Kipleri ve Sağlık</h2>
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
          <span class="text-secondary">Ön Yüz:</span>
          <strong data-testid="mode-frontend">
            {{ tr.modes.frontendMocks[String(healthStore.isFrontendMock)] }}
          </strong>
        </div>
        <div class="d-flex justify-space-between ga-2">
          <span class="text-secondary">ML Modeli:</span>
          <strong data-testid="mode-ml">
            {{
              tr.modes.modelBackend[healthStore.modes.modelBackend] ||
              healthStore.modes.modelBackend
            }}
            <span v-if="healthStore.modelVersion">({{ healthStore.modelVersion }})</span>
          </strong>
        </div>
        <div class="d-flex justify-space-between ga-2">
          <span class="text-secondary">Link Kontrolü:</span>
          <strong data-testid="mode-link">
            {{
              tr.modes.safeBrowsingMode[healthStore.modes.safeBrowsingMode] ||
              healthStore.modes.safeBrowsingMode
            }}
          </strong>
        </div>
      </div>

      <v-divider class="my-2" />

      <div class="text-subtitle-2 font-weight-bold mb-2">Bağlı Servisler</div>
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
            :color="serviceStatusColor(healthStore.services[svc.key])"
            class="font-weight-bold"
          >
            {{ serviceStatusLabel(healthStore.services[svc.key]) }}
          </v-chip>
        </div>
      </div>
    </v-card>
  </v-menu>
</template>
