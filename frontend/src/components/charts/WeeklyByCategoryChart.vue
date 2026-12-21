<script setup>
import { computed, ref } from 'vue'
import { Bar } from 'vue-chartjs'
import { getChartTheme } from './chartSetup.js'
import { useAppTheme } from '@/composables/useAppTheme.js'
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

const weekStarts = computed(() => props.data?.weekStarts || [])
const seriesList = computed(() => props.data?.series || [])

const hasData = computed(() => weekStarts.value.length > 0 && seriesList.value.length > 0)

const { isLight } = useAppTheme()
const chartTheme = computed(() => getChartTheme(isLight.value))

const chartData = computed(() => ({
  labels: weekStarts.value,
  datasets: seriesList.value.map((serie, idx) => ({
    label: serie.name || tr.categories[serie.slug] || serie.slug,
    backgroundColor: chartTheme.value.palette[idx % chartTheme.value.palette.length],
    borderRadius: 3,
    data: weekStarts.value.map((_, wIdx) => serie.counts?.[wIdx] ?? 0),
  })),
}))

const chartOptions = computed(() => {
  const t = chartTheme.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom',
        labels: { color: t.textColor, font: { family: t.fontFamily, size: 12 } },
      },
      tooltip: {
        enabled: true,
        backgroundColor: t.tooltipBg,
        titleColor: t.tooltipText,
        bodyColor: t.tooltipText,
        borderColor: t.tooltipBorder,
        borderWidth: 1,
        titleFont: { family: t.monoFamily },
        bodyFont: { family: t.fontFamily },
      },
    },
    scales: {
      x: {
        stacked: true,
        grid: { color: t.gridColor },
        ticks: { color: t.mutedColor, font: { family: t.monoFamily, size: 11 } },
        title: {
          display: true,
          text: 'Hafta Başlangıcı',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
      y: {
        stacked: true,
        beginAtZero: true,
        grid: { color: t.gridColor },
        ticks: { color: t.mutedColor, font: { family: t.monoFamily, size: 11 } },
        title: {
          display: true,
          text: 'Olay Sayısı',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
    },
  }
})
</script>

<template>
  <v-card class="fs-surface-card pa-5" data-testid="chart-weekly-category">
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
      <div>
        <div class="fs-mono-label mb-1">Kategoriler · GET /stats/weekly-by-category</div>
        <h2 class="fs-section-heading mb-0">Haftalara Göre Risk Kategorileri</h2>
        <div class="text-body-2 fs-muted">Yığılmış sütun — hafta sınırları sunucudan alınır</div>
      </div>
      <v-switch
        v-model="showTable"
        :label="tr.buttons.showAsTable"
        color="primary"
        density="compact"
        hide-details
        data-testid="weekly-table-toggle"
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
      v-else-if="!hasData"
      icon="mdi-chart-bar-stacked"
      title="Kategori verisi bulunamadı"
      description="Seçili hafta aralığında risk olayı kaydı yok."
    />

    <template v-else>
      <v-table v-if="showTable" density="comfortable" class="border rounded-lg mb-3">
        <thead>
          <tr>
            <th scope="col">Kategori</th>
            <th v-for="w in weekStarts" :key="w" scope="col" class="text-right">{{ w }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="serie in seriesList" :key="serie.slug">
            <td class="font-weight-medium">
              {{ serie.name || tr.categories[serie.slug] || serie.slug }}
            </td>
            <td v-for="(w, idx) in weekStarts" :key="`${serie.slug}-${w}`" class="text-right">
              {{ serie.counts?.[idx] ?? 0 }}
            </td>
          </tr>
        </tbody>
      </v-table>

      <figure
        v-else
        style="height: 320px; margin: 0"
        aria-label="Haftalara göre risk kategorileri yığılmış sütun grafiği"
      >
        <Bar :data="chartData" :options="chartOptions" />
      </figure>
    </template>

    <div class="font-mono text-caption fs-muted mt-3">
      Kaynak: <code>risk_events</code> → haftalık kategori kümeleme →
      <code>GET /stats/weekly-by-category</code>
    </div>
  </v-card>
</template>
