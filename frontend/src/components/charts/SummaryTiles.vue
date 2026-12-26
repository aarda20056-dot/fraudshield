<script setup>
import { computed, ref } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  data: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: Object, default: null },
})

defineEmits(['retry'])

const showTable = ref(false)

const fraudPercentText = computed(() => {
  const rate = props.data?.fraudRate
  if (typeof rate !== 'number') return '—'
  return `%${(rate * 100).toFixed(1)}`
})

const summaryRows = computed(() => {
  if (!props.data) return []
  return [
    { metric: 'Toplam Kontrol Edilen Mesaj', value: props.data.total ?? 0 },
    { metric: 'Dolandırıcılık Oranı', value: fraudPercentText.value },
    { metric: 'Etkin Model Sürümü', value: props.data.activeModelVersion || '—' },
    { metric: `${tr.labels.normal} (Label)`, value: props.data.byLabel?.normal ?? 0 },
    {
      metric: `${tr.labels.advertisement} (Label)`,
      value: props.data.byLabel?.advertisement ?? 0,
    },
    { metric: `${tr.labels.fraud} (Label)`, value: props.data.byLabel?.fraud ?? 0 },
    { metric: tr.riskLevels.low.label, value: props.data.byRiskLevel?.low ?? 0 },
    { metric: tr.riskLevels.medium.label, value: props.data.byRiskLevel?.medium ?? 0 },
    { metric: tr.riskLevels.high.label, value: props.data.byRiskLevel?.high ?? 0 },
  ]
})
</script>

<template>
  <v-card class="fs-surface-card pa-5" data-testid="chart-summary-tiles">
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
      <div>
        <div class="fs-mono-label mb-1">Özet · GET /stats/summary</div>
        <h2 class="fs-section-heading mb-0">Genel Özet Kutucukları</h2>
        <div class="font-mono text-body-2 fs-muted">
          Son {{ data?.weeks ?? '—' }} haftalık dağılım
        </div>
      </div>
      <v-switch
        v-model="showTable"
        :label="tr.buttons.showAsTable"
        color="primary"
        density="compact"
        hide-details
        data-testid="summary-table-toggle"
      />
    </div>

    <ErrorBox
      v-if="error"
      :message="error.message"
      :request-id="error.requestId || ''"
      @retry="$emit('retry')"
    />

    <v-skeleton-loader v-else-if="loading" type="image" class="mb-3" />

    <EmptyState
      v-else-if="!data"
      icon="mdi-chart-box-outline"
      title="Özet verisi bulunamadı"
      description="Seçili dönem için istatistik kaydı henüz oluşmamış."
    />

    <template v-else>
      <v-table v-if="showTable" density="comfortable" class="border rounded-lg mb-3">
        <thead>
          <tr>
            <th scope="col">Ölçüm</th>
            <th scope="col" class="text-right">Değer</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in summaryRows" :key="row.metric">
            <td>{{ row.metric }}</td>
            <td class="text-right font-weight-bold">{{ row.value }}</td>
          </tr>
        </tbody>
      </v-table>

      <div v-else>
        <v-row class="mb-2" aria-label="Özet istatistik kutucukları">
          <v-col cols="12" sm="4">
            <div class="fs-tint-box pa-4 h-100" style="border-left: 3px solid var(--navy)">
              <div class="fs-mono-label">Toplam Mesaj</div>
              <div
                class="font-mono text-h4 font-weight-bold mt-1"
                style="color: var(--ink); font-variant-numeric: tabular-nums"
              >
                {{ data.total }}
              </div>
            </div>
          </v-col>
          <v-col cols="12" sm="4">
            <div class="fs-tint-box pa-4 h-100" style="border-left: 3px solid var(--red-700)">
              <div class="fs-mono-label">Dolandırıcılık Oranı</div>
              <div
                class="font-mono text-h4 font-weight-bold mt-1"
                style="color: var(--red-700); font-variant-numeric: tabular-nums"
              >
                {{ fraudPercentText }}
              </div>
            </div>
          </v-col>
          <v-col cols="12" sm="4">
            <div class="fs-tint-box pa-4 h-100" style="border-left: 3px solid var(--rule-2)">
              <div class="fs-mono-label">Etkin Model</div>
              <div class="font-mono text-h4 font-weight-bold mt-1" style="color: var(--ink)">
                {{ data.activeModelVersion || '—' }}
              </div>
            </div>
          </v-col>
        </v-row>

        <v-row>
          <v-col cols="12" md="6">
            <div class="fs-tint-box pa-3">
              <div class="fs-mono-label mb-2">Etiket Dağılımı</div>
              <div class="d-flex flex-wrap justify-space-between ga-2 text-body-1">
                <span
                  >{{ tr.labels.normal }}:
                  <strong class="font-mono">{{ data.byLabel?.normal ?? 0 }}</strong></span
                >
                <span
                  >{{ tr.labels.advertisement }}:
                  <strong class="font-mono">{{ data.byLabel?.advertisement ?? 0 }}</strong></span
                >
                <span
                  >{{ tr.labels.fraud }}:
                  <strong class="font-mono">{{ data.byLabel?.fraud ?? 0 }}</strong></span
                >
              </div>
            </div>
          </v-col>
          <v-col cols="12" md="6">
            <div class="fs-tint-box pa-3">
              <div class="fs-mono-label mb-2">Risk Bandı Dağılımı</div>
              <div class="d-flex flex-wrap justify-space-between ga-2 text-body-1">
                <span
                  >{{ tr.riskLevels.low.label }}:
                  <strong class="font-mono">{{ data.byRiskLevel?.low ?? 0 }}</strong></span
                >
                <span
                  >{{ tr.riskLevels.medium.label }}:
                  <strong class="font-mono">{{ data.byRiskLevel?.medium ?? 0 }}</strong></span
                >
                <span
                  >{{ tr.riskLevels.high.label }}:
                  <strong class="font-mono">{{ data.byRiskLevel?.high ?? 0 }}</strong></span
                >
              </div>
            </div>
          </v-col>
        </v-row>
      </div>
    </template>

    <div class="font-mono text-caption fs-muted mt-3">
      Kaynak: <code>daily_stats</code> → <code>summaryPipeline</code> →
      <code>GET /stats/summary</code>
    </div>
  </v-card>
</template>
