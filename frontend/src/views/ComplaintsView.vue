<script setup>
import { computed, onMounted, ref } from 'vue'
import { useDisplay } from 'vuetify'
import { useComplaintsStore } from '@/stores/complaints.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const complaintsStore = useComplaintsStore()
const { mdAndUp } = useDisplay()

const retryingId = ref('')
const retryError = ref(null)

const headers = [
  { title: 'İhbar No', key: 'complaintNo', sortable: false },
  { title: 'Gönderen', key: 'reportedNumber', sortable: false },
  { title: 'Tarih', key: 'createdAt', sortable: false },
  { title: 'Durum', key: 'status', sortable: false },
  { title: 'İşlem', key: 'actions', sortable: false, align: 'end' },
]

const totalPages = computed(() =>
  Math.max(1, Math.ceil(complaintsStore.total / complaintsStore.limit))
)

function statusColor(status) {
  if (status === 'resolved') return 'success'
  if (status === 'failed' || status === 'rejected') return 'error'
  if (status === 'in_review') return 'warning'
  return 'info'
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

async function retryComplaint(item) {
  retryError.value = null
  retryingId.value = item.id
  try {
    await complaintsStore.createOrRetry(item.messageId)
    await complaintsStore.fetchList(complaintsStore.page)
  } catch (err) {
    retryError.value = err
  } finally {
    retryingId.value = ''
  }
}

onMounted(() => {
  complaintsStore.fetchList(1)
})
</script>

<template>
  <div>
    <PageHeader
      title="İhbarlarım"
      subtitle="Oluşturduğunuz ihbarları ve kurum tarafındaki son durumlarını buradan izleyebilirsiniz."
    />

    <div
      class="fs-tint-box pa-4 mb-5 d-flex align-start ga-3"
      style="border-left: 3px solid var(--navy)"
    >
      <v-icon icon="mdi-information-outline" style="color: var(--navy)" aria-hidden="true" />
      <span class="text-body-2" style="color: var(--ink-2)">
        {{ tr.disclaimers.complaintSimulation }}
      </span>
    </div>

    <ErrorBox
      v-if="retryError"
      :message="retryError.message"
      :request-id="retryError.requestId || ''"
      :show-retry="false"
    />

    <ErrorBox
      v-if="complaintsStore.error"
      :message="complaintsStore.error.message"
      :request-id="complaintsStore.error.requestId || ''"
      @retry="complaintsStore.fetchList(complaintsStore.page)"
    />

    <v-skeleton-loader v-if="complaintsStore.loading" type="table" class="mb-4" />

    <EmptyState
      v-else-if="!complaintsStore.error && complaintsStore.items.length === 0"
      icon="mdi-file-alert-outline"
      title="Henüz ihbarınız yok"
      description="Şüpheli bir mesajı inceledikten sonra 'İhbar et' düğmesiyle kayıt oluşturabilirsiniz."
      action-label="Mesaj Kontrol Et"
      action-to="/analyze"
    />

    <template v-else-if="!complaintsStore.error">
      <v-data-table-server
        v-if="mdAndUp"
        :headers="headers"
        :items="complaintsStore.items"
        :items-length="complaintsStore.total"
        :items-per-page="complaintsStore.limit"
        :page="complaintsStore.page"
        hide-default-footer
        class="mb-4"
      >
        <template #[`item.complaintNo`]="{ item }">
          <code class="font-mono">{{ item.complaintNo || '—' }}</code>
        </template>
        <template #[`item.createdAt`]="{ item }">
          <span class="font-mono text-body-2">{{ formatDate(item.createdAt) }}</span>
        </template>
        <template #[`item.status`]="{ item }">
          <v-chip
            :color="statusColor(item.status)"
            variant="tonal"
            rounded="sm"
            size="small"
            class="font-weight-bold font-mono"
          >
            {{ tr.complaintStatuses[item.status] || item.status }}
          </v-chip>
        </template>
        <template #[`item.actions`]="{ item }">
          <div class="d-flex justify-end ga-2 py-1">
            <v-btn
              v-if="item.status === 'failed'"
              color="error"
              variant="flat"
              rounded="sm"
              size="small"
              :loading="retryingId === item.id"
              @click="retryComplaint(item)"
            >
              {{ tr.buttons.resend }}
            </v-btn>
            <v-btn
              variant="outlined"
              color="primary"
              rounded="sm"
              size="small"
              :to="`/complaints/${item.id}`"
            >
              Detay
            </v-btn>
          </div>
        </template>
      </v-data-table-server>

      <div v-else class="d-flex flex-column ga-3 mb-4">
        <v-card v-for="item in complaintsStore.items" :key="item.id" class="fs-surface-card pa-4">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
            <code class="font-mono font-weight-bold">{{ item.complaintNo || '—' }}</code>
            <v-chip
              :color="statusColor(item.status)"
              variant="tonal"
              rounded="sm"
              size="small"
              class="font-weight-bold font-mono"
            >
              {{ tr.complaintStatuses[item.status] || item.status }}
            </v-chip>
          </div>
          <div class="mb-1">
            <span class="fs-mono-label mr-2">Gönderen</span>
            <span class="font-mono">{{ item.reportedNumber }}</span>
          </div>
          <div class="font-mono text-body-2 fs-muted mb-3">{{ formatDate(item.createdAt) }}</div>
          <div class="d-flex flex-column ga-2">
            <v-btn
              v-if="item.status === 'failed'"
              color="error"
              variant="flat"
              rounded="sm"
              block
              :loading="retryingId === item.id"
              @click="retryComplaint(item)"
            >
              {{ tr.buttons.resend }}
            </v-btn>
            <v-btn
              color="primary"
              variant="outlined"
              rounded="sm"
              block
              :to="`/complaints/${item.id}`"
            >
              Detayı Gör
            </v-btn>
          </div>
        </v-card>
      </div>

      <div class="d-flex flex-wrap align-center justify-space-between ga-3">
        <div class="font-mono text-body-2 fs-muted">Toplam {{ complaintsStore.total }} ihbar</div>
        <v-pagination
          :model-value="complaintsStore.page"
          :length="totalPages"
          :total-visible="mdAndUp ? 5 : 3"
          density="comfortable"
          @update:model-value="complaintsStore.fetchList($event)"
        />
      </div>
    </template>
  </div>
</template>
