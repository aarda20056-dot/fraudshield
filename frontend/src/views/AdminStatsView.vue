<script setup>
import { onMounted } from 'vue'
import { useStatsStore } from '@/stores/stats.js'
import PageHeader from '@/components/PageHeader.vue'
import SummaryTiles from '@/components/charts/SummaryTiles.vue'
import WeeklyByCategoryChart from '@/components/charts/WeeklyByCategoryChart.vue'
import TopReportedNumbersChart from '@/components/charts/TopReportedNumbersChart.vue'
import MaliciousDomainsChart from '@/components/charts/MaliciousDomainsChart.vue'
import tr from '@/locales/tr.js'

const statsStore = useStatsStore()

const weekOptions = [
  { title: 'Son 4 hafta', value: 4 },
  { title: 'Son 8 hafta', value: 8 },
  { title: 'Son 12 hafta', value: 12 },
]

const limitOptions = [
  { title: 'İlk 5', value: 5 },
  { title: 'İlk 10', value: 10 },
  { title: 'İlk 20', value: 20 },
]

function refreshAll() {
  void statsStore.fetchAll()
}

onMounted(() => {
  refreshAll()
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.adminStats"
      subtitle="Mesaj analizi, risk kategorileri, ihbarlı numaralar ve zararlı alan adları istatistikleri."
    >
      <template #actions>
        <v-btn
          color="primary"
          variant="outlined"
          rounded="sm"
          class="tap-target"
          prepend-icon="mdi-refresh"
          @click="refreshAll"
        >
          Yenile
        </v-btn>
      </template>
    </PageHeader>

    <v-card class="fs-surface-card pa-4 mb-5">
      <div class="fs-mono-label mb-3">Dönem ve Sıralama</div>
      <v-row align="center">
        <v-col cols="12" sm="6" md="4">
          <v-select
            v-model="statsStore.weeks"
            :items="weekOptions"
            item-title="title"
            item-value="value"
            label="Dönem (Hafta)"
            hide-details
            data-testid="stats-weeks-select"
            @update:model-value="refreshAll"
          />
        </v-col>
        <v-col cols="12" sm="6" md="4">
          <v-select
            v-model="statsStore.limit"
            :items="limitOptions"
            item-title="title"
            item-value="value"
            label="Sıralama Sınırı"
            hide-details
            data-testid="stats-limit-select"
            @update:model-value="refreshAll"
          />
        </v-col>
      </v-row>
    </v-card>

    <div class="d-flex flex-column ga-5">
      <SummaryTiles
        :data="statsStore.summary.data"
        :loading="statsStore.summary.loading"
        :error="statsStore.summary.error"
        @retry="statsStore.fetchSummary()"
      />

      <WeeklyByCategoryChart
        :data="statsStore.weeklyByCategory.data"
        :loading="statsStore.weeklyByCategory.loading"
        :error="statsStore.weeklyByCategory.error"
        @retry="statsStore.fetchWeeklyByCategory()"
      />

      <v-row>
        <v-col cols="12" lg="6">
          <TopReportedNumbersChart
            :data="statsStore.topReportedNumbers.data"
            :loading="statsStore.topReportedNumbers.loading"
            :error="statsStore.topReportedNumbers.error"
            @retry="statsStore.fetchTopReportedNumbers()"
          />
        </v-col>
        <v-col cols="12" lg="6">
          <MaliciousDomainsChart
            :data="statsStore.maliciousDomains.data"
            :loading="statsStore.maliciousDomains.loading"
            :error="statsStore.maliciousDomains.error"
            @retry="statsStore.fetchMaliciousDomains()"
          />
        </v-col>
      </v-row>
    </div>
  </div>
</template>
