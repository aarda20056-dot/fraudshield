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

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short' }).format(new Date(iso))
}

const { isLight } = useAppTheme()
const chartTheme = computed(() => getChartTheme(isLight.value))

const chartData = computed(() => ({
  labels: items.value.map((item) => item.maskedNumber),
  datasets: [
    {
      label: 'İhbar Sayısı (Dönem)',
      backgroundColor: chartTheme.value.palette[0],
      borderRadius: 3,
      data: items.value.map((item) => item.total),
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
          text: 'İhbar Sayısı',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
      y: {
        grid: { color: t.gridColor },
        ticks: { color: t.mutedColor, font: { family: t.monoFamily, size: 11 } },
        title: {
          display: true,
          text: 'Maskelenmiş Numara / Gönderen',
          color: t.textColor,
          font: { family: t.fontFamily },
        },
      },
    },
  }
})
</script>

<template>
  <v-card class="fs-surface-card pa-5" data-testid="chart-top-numbers">
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
      <div>
        <div class="fs-mono-label mb-1">Gönderenler · GET /stats/top-reported-numbers</div>
        <h2 class="fs-section-heading mb-0">En Çok İhbar Edilen Numaralar</h2>
        <div class="text-body-2 fs-muted">
          Maskelenmiş gönderen kayıtları (değiştirilmeden gösterilir)
        </div>
      </div>
      <v-switch
        v-model="showTable"
        :label="tr.buttons.showAsTable"
        color="primary"
        density="compact"
        hide-details
        data-testid="numbers-table-toggle"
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
      icon="mdi-phone-alert-outline"
      title="İhbar edilen numara bulunamadı"
      description="Seçili dönemde ihbar edilen gönderen kaydı bulunmuyor."
    />

    <template v-else>
      <v-table v-if="showTable" density="comfortable" class="border rounded-lg mb-3">
        <thead>
          <tr>
            <th scope="col">Maskelenmiş Numara</th>
            <th scope="col" class="text-right">Dönem İhbarı</th>
            <th scope="col" class="text-right">Toplam İhbar</th>
            <th scope="col" class="text-right">İlk İhbar</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.maskedNumber">
            <td>
              <code>{{ item.maskedNumber }}</code>
            </td>
            <td class="text-right font-weight-bold">{{ item.total }}</td>
            <td class="text-right">{{ item.reportCount ?? '—' }}</td>
            <td class="text-right">{{ formatDate(item.firstReportedAt) }}</td>
          </tr>
        </tbody>
      </v-table>

      <figure
        v-else
        style="height: 280px; margin: 0"
        aria-label="En çok ihbar edilen numaralar yatay çubuk grafiği"
      >
        <Bar :data="chartData" :options="chartOptions" />
      </figure>
    </template>

    <div class="font-mono text-caption fs-muted mt-3">
      Kaynak: <code>complaints</code> + <code>reported_numbers</code> →
      <code>GET /stats/top-reported-numbers</code>
    </div>
  </v-card>
</template>
