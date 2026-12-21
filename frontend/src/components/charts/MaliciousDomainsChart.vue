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

const items = computed(() => props.data?.items || [])

const { isLight } = useAppTheme()
const chartTheme = computed(() => getChartTheme(isLight.value))

const chartData = computed(() => ({
  labels: items.value.map((item) => item.domain),
  datasets: [
    {
      label: 'Tespit Sayısı',
      backgroundColor: chartTheme.value.palette[1],
      borderRadius: 3,
      data: items.value.map((item) => item.count),
    },
  ],
}))

const chartOptions = computed(() => {
  const t = chartTheme.value
  return {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom',
        labels: { color: t.textColor, font: { family: t.fontFamily, size: 12 } },
      },
      tooltip: {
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
        beginAtZero: true,
        grid: { color: t.gridColor },
        ticks: { color: t.mutedColor, font: { family: t.monoFamily, size: 11 } },
        title: {
          display: true,
          text: 'Görülme Sayısı',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
      y: {
        grid: { color: t.gridColor },
        ticks: { color: t.mutedColor, font: { family: t.monoFamily, size: 11 } },
        title: {
          display: true,
          text: 'Zararlı Alan Adı (Tıklanamaz)',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
    },
  }
})
</script>

<template>
  <v-card class="fs-surface-card pa-5" data-testid="chart-malicious-domains">
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
      <div>
        <div class="fs-mono-label mb-1">Alan Adları · GET /stats/malicious-domains</div>
        <h2 class="fs-section-heading mb-0">En Sık Zararlı Alan Adları</h2>
        <div class="text-body-2 fs-muted">
          Güvenlik nedeniyle alan adları tıklanamaz düz metin olarak gösterilir
        </div>
      </div>
      <v-switch
        v-model="showTable"
        :label="tr.buttons.showAsTable"
        color="primary"
        density="compact"
        hide-details
        data-testid="domains-table-toggle"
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
      v-else-if="items.length === 0"
      icon="mdi-web-off"
      title="Zararlı alan adı bulunamadı"
      description="Seçili dönemde tespit edilmiş zararlı alan adı yok."
    />

    <template v-else>
      <v-table v-if="showTable" density="comfortable" class="border rounded-lg mb-3">
        <thead>
          <tr>
            <th scope="col">Alan Adı</th>
            <th scope="col" class="text-right">Sayı</th>
            <th scope="col">Kara Liste</th>
            <th scope="col">Kaynak</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.domain">
            <td>
              <code>{{ item.domain }}</code>
            </td>
            <td class="text-right font-weight-bold">{{ item.count }}</td>
            <td>{{ item.isBlacklisted ? 'Evet' : 'Hayır' }}</td>
            <td>{{ tr.linkSources[item.blacklistSource] || item.blacklistSource || '—' }}</td>
          </tr>
        </tbody>
      </v-table>

      <figure
        v-else
        style="height: 280px; margin: 0"
        aria-label="En sık zararlı alan adları yatay çubuk grafiği"
      >
        <Bar :data="chartData" :options="chartOptions" />
      </figure>
    </template>

    <div class="font-mono text-caption fs-muted mt-3">
      Kaynak: <code>messages.links[]</code> → alan adı kümeleme →
      <code>GET /stats/malicious-domains</code>
    </div>
  </v-card>
</template>
