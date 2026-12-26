<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useHistoryStore } from '@/stores/history.js'
import PageHeader from '@/components/PageHeader.vue'
import RiskIndicator from '@/components/RiskIndicator.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const router = useRouter()
const historyStore = useHistoryStore()
const { mdAndUp } = useDisplay()

const label = ref('')
const riskLevel = ref('')
const datePreset = ref('')
const fromDate = ref('')
const toDate = ref('')
const searchQ = ref('')
const currentPage = ref(1)

const labelOptions = [
  { title: 'Tümü', value: '' },
  { title: tr.labels.normal, value: 'normal' },
  { title: tr.labels.advertisement, value: 'advertisement' },
  { title: tr.labels.fraud, value: 'fraud' },
]

const riskOptions = [
  { title: 'Tümü', value: '' },
  { title: tr.riskLevels.low.label, value: 'low' },
  { title: tr.riskLevels.medium.label, value: 'medium' },
  { title: tr.riskLevels.high.label, value: 'high' },
]

const dateOptions = [
  { title: 'Tüm tarihler', value: '' },
  { title: 'Bugün', value: 'today' },
  { title: 'Son 7 gün', value: '7d' },
  { title: 'Son 30 gün', value: '30d' },
  { title: 'Özel tarih aralığı', value: 'custom' },
]

const headers = [
  { title: 'Tarih', key: 'createdAt', sortable: false },
  { title: 'Mesaj Özeti', key: 'textPreview', sortable: false },
  { title: 'Tür', key: 'label', sortable: false },
  { title: 'Risk Durumu', key: 'riskLevel', sortable: false },
  { title: 'İşlem', key: 'actions', sortable: false, align: 'end' },
]

const totalPages = computed(() => Math.max(1, Math.ceil(historyStore.total / historyStore.limit)))

function toYmd(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function onPresetChange(preset) {
  datePreset.value = preset
  if (!preset) {
    fromDate.value = ''
    toDate.value = ''
  } else if (preset !== 'custom') {
    const today = new Date()
    const start = new Date(today)
    if (preset === '7d') start.setDate(today.getDate() - 6)
    if (preset === '30d') start.setDate(today.getDate() - 29)
    fromDate.value = toYmd(start)
    toDate.value = toYmd(today)
  }
  applyFilters()
}

function syncFromRoute() {
  const q = route.query
  label.value = typeof q.label === 'string' ? q.label : ''
  riskLevel.value = typeof q.riskLevel === 'string' ? q.riskLevel : ''
  fromDate.value = typeof q.from === 'string' ? q.from : ''
  toDate.value = typeof q.to === 'string' ? q.to : ''
  searchQ.value = typeof q.q === 'string' ? q.q : ''
  if (fromDate.value || toDate.value) {
    datePreset.value = datePreset.value || 'custom'
  } else {
    datePreset.value = ''
  }
  const parsedPage = Number(q.page || 1)
  currentPage.value = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1

  historyStore.page = currentPage.value
  historyStore.limit = 10
  historyStore.filters = {
    label: label.value,
    riskLevel: riskLevel.value,
    from: fromDate.value,
    to: toDate.value,
    q: searchQ.value,
  }
  historyStore.fetchList()
}

function pushQuery(nextPage) {
  const query = {}
  if (nextPage > 1) query.page = String(nextPage)
  if (label.value) query.label = label.value
  if (riskLevel.value) query.riskLevel = riskLevel.value
  if (fromDate.value) query.from = fromDate.value
  if (toDate.value) query.to = toDate.value
  const trimmedQ = (searchQ.value ?? '').trim()
  if (trimmedQ) query.q = trimmedQ
  router.replace({ path: '/history', query })
}

function applyFilters() {
  pushQuery(1)
}

function changePage(nextPage) {
  pushQuery(nextPage)
}

function clearFilters() {
  label.value = ''
  riskLevel.value = ''
  datePreset.value = ''
  fromDate.value = ''
  toDate.value = ''
  searchQ.value = ''
  router.replace({ path: '/history', query: {} })
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

function preview80(text) {
  if (!text) return ''
  return text.length > 80 ? `${text.slice(0, 80)}…` : text
}

watch(() => route.query, syncFromRoute, { immediate: true })
</script>

<template>
  <div>
    <PageHeader
      title="Mesaj Geçmişi"
      tail="hepsi bir arada."
      subtitle="Daha önce kontrol ettiğiniz mesajları tür, risk düzeyi ve tarihe göre süzebilirsiniz."
    />

    <section class="mb-8" aria-label="Filtreler">
      <v-row align="end">
        <v-col cols="12" sm="6" md="3">
          <label for="hist-q" class="d-block font-weight-medium mb-1">Metin Ara</label>
          <v-text-field
            id="hist-q"
            v-model="searchQ"
            placeholder="Kelime veya numara..."
            prepend-inner-icon="mdi-magnify"
            hide-details
            clearable
            @keyup.enter="applyFilters"
            @click:clear="applyFilters"
          />
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <label for="hist-label" class="d-block font-weight-medium mb-1">Mesaj Türü</label>
          <v-select
            id="hist-label"
            v-model="label"
            :items="labelOptions"
            item-title="title"
            item-value="value"
            hide-details
            @update:model-value="applyFilters"
          />
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <label for="hist-risk" class="d-block font-weight-medium mb-1">Risk Seviyesi</label>
          <v-select
            id="hist-risk"
            v-model="riskLevel"
            :items="riskOptions"
            item-title="title"
            item-value="value"
            hide-details
            @update:model-value="applyFilters"
          />
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <label for="hist-date" class="d-block font-weight-medium mb-1">Tarih Aralığı</label>
          <v-select
            id="hist-date"
            :model-value="datePreset"
            :items="dateOptions"
            item-title="title"
            item-value="value"
            hide-details
            @update:model-value="onPresetChange"
          />
        </v-col>

        <template v-if="datePreset === 'custom'">
          <v-col cols="12" sm="6" md="3">
            <label for="hist-from" class="d-block font-weight-medium mb-1">Başlangıç</label>
            <v-text-field
              id="hist-from"
              v-model="fromDate"
              type="date"
              hide-details
              @change="applyFilters"
            />
          </v-col>
          <v-col cols="12" sm="6" md="3">
            <label for="hist-to" class="d-block font-weight-medium mb-1">Bitiş</label>
            <v-text-field
              id="hist-to"
              v-model="toDate"
              type="date"
              hide-details
              @change="applyFilters"
            />
          </v-col>
        </template>

        <v-col cols="12" class="d-flex flex-wrap ga-2 pt-2">
          <v-btn
            color="primary"
            variant="flat"
            rounded="sm"
            prepend-icon="mdi-filter"
            @click="applyFilters"
          >
            Filtrele
          </v-btn>
          <v-btn variant="outlined" rounded="sm" @click="clearFilters">Filtreleri Temizle</v-btn>
        </v-col>
      </v-row>
    </section>

    <ErrorBox
      v-if="historyStore.error"
      :message="historyStore.error.message"
      :request-id="historyStore.error.requestId || ''"
      @retry="historyStore.fetchList()"
    />

    <v-skeleton-loader v-if="historyStore.loading" type="table" class="mb-4" />

    <EmptyState
      v-else-if="!historyStore.error && historyStore.items.length === 0"
      icon="mdi-history"
      title="Kayıtlı mesaj bulunamadı"
      description="Seçtiğiniz filtrelere uygun kontrol kaydı yok veya henüz hiç mesaj kontrol etmediniz."
      action-label="Mesaj Kontrol Et"
      action-to="/analyze"
    />

    <template v-else-if="!historyStore.error">
      <v-data-table-server
        v-if="mdAndUp"
        :headers="headers"
        :items="historyStore.items"
        :items-length="historyStore.total"
        :items-per-page="historyStore.limit"
        :page="currentPage"
        hide-default-footer
        class="mb-4"
      >
        <template #[`item.createdAt`]="{ item }">
          <span class="fs-num text-body-2 text-no-wrap">{{ formatDate(item.createdAt) }}</span>
        </template>
        <template #[`item.textPreview`]="{ item }">
          <span>{{ preview80(item.textPreview) }}</span>
        </template>
        <template #[`item.label`]="{ item }">
          <span class="font-weight-medium">{{ tr.labels[item.label] || item.label }}</span>
        </template>
        <template #[`item.riskLevel`]="{ item }">
          <RiskIndicator :risk-level="item.riskLevel" :risk-score="item.riskScore" compact />
        </template>
        <template #[`item.actions`]="{ item }">
          <v-btn
            variant="text"
            color="primary"
            size="small"
            rounded="sm"
            append-icon="mdi-arrow-right"
            :to="`/history/${item.id}`"
          >
            Detay
          </v-btn>
        </template>
      </v-data-table-server>

      <div v-else class="fs-rows mb-4">
        <div v-for="item in historyStore.items" :key="item.id" class="pa-4">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
            <span class="fs-num text-body-2 fs-muted">{{ formatDate(item.createdAt) }}</span>
            <RiskIndicator :risk-level="item.riskLevel" :risk-score="item.riskScore" compact />
          </div>
          <div class="font-weight-bold mb-1">{{ tr.labels[item.label] || item.label }}</div>
          <p class="text-body-1 mb-3">{{ preview80(item.textPreview) }}</p>
          <v-btn color="primary" variant="outlined" rounded="sm" block :to="`/history/${item.id}`">
            Detayı Gör
          </v-btn>
        </div>
      </div>

      <div class="d-flex flex-wrap align-center justify-space-between ga-3">
        <div class="fs-num text-body-2 fs-muted">Toplam {{ historyStore.total }} kayıt</div>
        <v-pagination
          :model-value="currentPage"
          :length="totalPages"
          :total-visible="mdAndUp ? 5 : 3"
          :density="mdAndUp ? 'default' : 'compact'"
          @update:model-value="changePage"
        />
      </div>
    </template>
  </div>
</template>
