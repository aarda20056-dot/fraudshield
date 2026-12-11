<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useComplaintsStore } from '@/stores/complaints.js'
import PageHeader from '@/components/PageHeader.vue'
import TechnicalDetailPanel from '@/components/TechnicalDetailPanel.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const complaintsStore = useComplaintsStore()
const retryError = ref(null)

async function loadComplaint() {
  retryError.value = null
  try {
    await complaintsStore.fetchById(route.params.id)
  } catch {
    // Error handled in store
  }
}

async function handleRetry() {
  if (!complaintsStore.current) return
  retryError.value = null
  try {
    await complaintsStore.createOrRetry(complaintsStore.current.messageId)
    await loadComplaint()
  } catch (err) {
    retryError.value = err
  }
}

function statusColor(status) {
  if (status === 'resolved' || status === 'received') return 'success'
  if (status === 'failed' || status === 'rejected') return 'error'
  if (status === 'in_review') return 'warning'
  return 'info'
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(iso))
}

watch(() => route.params.id, loadComplaint, { immediate: true })
</script>

<template>
  <div>
    <PageHeader title="İhbar Detayı" back-to="/complaints" back-label="İhbarlarıma dön">
      <template #actions>
        <v-btn
          variant="outlined"
          color="primary"
          prepend-icon="mdi-refresh"
          :loading="complaintsStore.detailLoading"
          @click="loadComplaint"
        >
          {{ tr.buttons.refreshStatus }}
        </v-btn>
      </template>
    </PageHeader>

    <v-alert type="info" variant="tonal" border="start" class="mb-4">
      {{ tr.disclaimers.complaintSimulation }} {{ tr.disclaimers.complaintSyncNote }}
    </v-alert>

    <v-skeleton-loader v-if="complaintsStore.detailLoading" type="article, actions" />

    <EmptyState
      v-else-if="complaintsStore.detailError?.status === 404"
      icon="mdi-file-question-outline"
      title="İhbar bulunamadı"
      description="Bu ihbar kaydı bulunamadı veya size ait değil."
      action-label="İhbarlarıma Dön"
      action-to="/complaints"
    />

    <ErrorBox
      v-else-if="complaintsStore.detailError"
      :message="complaintsStore.detailError.message"
      :request-id="complaintsStore.detailError.requestId || ''"
      @retry="loadComplaint"
    />

    <template v-else-if="complaintsStore.current">
      <ErrorBox
        v-if="retryError"
        :message="retryError.message"
        :request-id="retryError.requestId || ''"
        :show-retry="false"
      />

      <v-alert
        v-if="complaintsStore.current.status === 'failed'"
        type="error"
        variant="tonal"
        border="start"
        class="mb-4"
      >
        <div class="d-flex flex-wrap align-center justify-space-between ga-3">
          <div>
            <div class="font-weight-bold">İhbar kuruma gönderilemedi (failed)</div>
            <div>Kurum servisi yanıt verdiğinde aynı kayıt üzerinden tekrar gönderebilirsiniz.</div>
          </div>
          <v-btn
            color="error"
            variant="flat"
            :loading="complaintsStore.submitting"
            @click="handleRetry"
          >
            {{ tr.buttons.resend }}
          </v-btn>
        </div>
      </v-alert>

      <v-card variant="outlined" class="pa-5 mb-5">
        <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-4">
          <div>
            <div class="text-body-2 text-secondary">Kurum İhbar Numarası</div>
            <div class="text-h5 font-weight-bold">
              {{ complaintsStore.current.complaintNo || 'Henüz oluşturulmadı' }}
            </div>
          </div>
          <v-chip
            :color="statusColor(complaintsStore.current.status)"
            variant="flat"
            size="large"
            class="font-weight-bold"
          >
            {{
              tr.complaintStatuses[complaintsStore.current.status] || complaintsStore.current.status
            }}
          </v-chip>
        </div>

        <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-4">
          <div>
            <strong>İhbar Edilen Gönderen:</strong> {{ complaintsStore.current.reportedNumber }}
          </div>
          <v-btn
            variant="outlined"
            color="primary"
            prepend-icon="mdi-message-text-outline"
            :to="`/history/${complaintsStore.current.messageId}`"
          >
            İlgili Mesajı Gör
          </v-btn>
        </div>

        <h3 class="text-subtitle-1 font-weight-bold mb-3">Durum Geçmişi</h3>
        <v-timeline density="compact" side="end">
          <v-timeline-item
            v-for="(entry, idx) in complaintsStore.current.statusHistory || []"
            :key="idx"
            :dot-color="statusColor(entry.status)"
            size="small"
          >
            <div class="font-weight-bold">
              {{ tr.complaintStatuses[entry.status] || entry.status }}
            </div>
            <div class="text-body-2 text-secondary">{{ formatDate(entry.at) }}</div>
            <div v-if="entry.note" class="text-body-2 mt-1">{{ entry.note }}</div>
          </v-timeline-item>
        </v-timeline>
      </v-card>

      <TechnicalDetailPanel mode="complaint" :complaint="complaintsStore.current" />
    </template>
  </div>
</template>
