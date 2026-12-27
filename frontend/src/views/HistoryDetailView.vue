<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useHistoryStore } from '@/stores/history.js'
import PageHeader from '@/components/PageHeader.vue'
import ResultCard from '@/components/ResultCard.vue'
import TechnicalDetailPanel from '@/components/TechnicalDetailPanel.vue'
import ComplaintConfirmDialog from '@/components/ComplaintConfirmDialog.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import EmptyState from '@/components/EmptyState.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const historyStore = useHistoryStore()
const complaintDialogOpen = ref(false)

async function loadDetail() {
  try {
    await historyStore.fetchDetail(route.params.id)
  } catch {
    // Error handled in store
  }
}

watch(() => route.params.id, loadDetail, { immediate: true })
</script>

<template>
  <div>
    <PageHeader title="Analiz Detayı" back-to="/history" back-label="Geçmişe dön" />

    <v-skeleton-loader v-if="historyStore.detailLoading" type="article, actions" />

    <EmptyState
      v-else-if="historyStore.detailError?.status === 404"
      icon="mdi-file-question-outline"
      title="Kayıt bulunamadı"
      description="Bu mesaj kaydı silinmiş veya size ait olmayabilir."
      action-label="Geçmişe Dön"
      action-to="/history"
    />

    <ErrorBox
      v-else-if="historyStore.detailError"
      :message="historyStore.detailError.message"
      :request-id="historyStore.detailError.requestId || ''"
      @retry="loadDetail"
    />

    <template v-else-if="historyStore.current">
      <div class="fs-surface-card pa-4 d-flex flex-wrap ga-6 mb-4 text-body-2">
        <div>
          <span class="fs-mono-label d-block">Kanal</span>
          <strong class="font-mono">
            {{ tr.channels[historyStore.current.channel] || historyStore.current.channel }}
          </strong>
        </div>
        <div>
          <span class="fs-mono-label d-block">Gönderen</span>
          <strong class="font-mono">{{ historyStore.current.sender || 'Belirtilmedi' }}</strong>
        </div>
      </div>

      <ResultCard
        :result="historyStore.current"
        :message-text="historyStore.current.text"
        :sender="historyStore.current.sender || ''"
        :feedback-loading="historyStore.feedbackLoading"
        :feedback-submitted="historyStore.feedbackSubmitted"
        :feedback-error="historyStore.feedbackError"
        :on-submit-feedback="historyStore.submitDetailFeedback"
        @report="complaintDialogOpen = true"
      />

      <TechnicalDetailPanel mode="analysis" :analysis="historyStore.current" />

      <ComplaintConfirmDialog
        v-model="complaintDialogOpen"
        :message-id="historyStore.current.id"
        :sender="historyStore.current.sender || ''"
        :message-preview="(historyStore.current.text || '').slice(0, 140)"
      />
    </template>
  </div>
</template>
