<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAdminStore } from '@/stores/admin.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import tr from '@/locales/tr.js'

const adminStore = useAdminStore()

const actionError = ref(null)
const actionSuccess = ref('')
const pendingAction = ref(null)

const dialogOpen = computed({
  get: () => Boolean(pendingAction.value),
  set: (val) => {
    if (!val) pendingAction.value = null
  },
})

const totalPages = computed(() =>
  Math.max(1, Math.ceil(adminStore.feedbackTotal / adminStore.feedbackLimit))
)

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

function openConfirm(item, status) {
  actionError.value = null
  actionSuccess.value = ''
  pendingAction.value = { item, status }
}

async function confirmReview() {
  if (!pendingAction.value) return
  const { item, status } = pendingAction.value
  try {
    await adminStore.reviewFeedback(item.id, status)
    actionSuccess.value =
      status === 'approved'
        ? 'Geri bildirim onaylandı ve yeniden eğitim havuzuna alındı.'
        : 'Geri bildirim reddedildi.'
    pendingAction.value = null
  } catch (err) {
    actionError.value = err
    pendingAction.value = null
  }
}

onMounted(() => {
  void adminStore.fetchPendingFeedback(1)
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.adminFeedback"
      subtitle="Kullanıcıların 'bu sonuç yanlış' bildirimlerini inceleyip onaylayın ya da reddedin."
    />

    <v-alert
      v-if="actionSuccess"
      type="success"
      variant="tonal"
      border="start"
      closable
      class="mb-4"
      @click:close="actionSuccess = ''"
    >
      {{ actionSuccess }}
    </v-alert>

    <ErrorBox
      v-if="actionError"
      :message="actionError.message"
      :request-id="actionError.requestId || ''"
      :show-retry="false"
    />

    <ErrorBox
      v-if="adminStore.feedbackError"
      :message="adminStore.feedbackError.message"
      :request-id="adminStore.feedbackError.requestId || ''"
      @retry="adminStore.fetchPendingFeedback(adminStore.feedbackPage)"
    />

    <v-skeleton-loader
      v-else-if="adminStore.feedbackLoading"
      type="list-item-three-line@3"
      class="mb-4"
    />

    <EmptyState
      v-else-if="adminStore.feedbackItems.length === 0"
      icon="mdi-comment-check-outline"
      title="Bekleyen geri bildirim yok"
      description="Şu anda incelenmeyi bekleyen kullanıcı geri bildirimi bulunmuyor."
    />

    <div v-else class="d-flex flex-column ga-4">
      <v-card
        v-for="item in adminStore.feedbackItems"
        :key="item.id"
        class="fs-surface-card pa-5"
        data-testid="feedback-item-card"
      >
        <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
          <div class="d-flex flex-wrap align-center ga-2">
            <v-chip color="secondary" variant="tonal" rounded="sm" size="small" class="font-mono">
              Model: {{ tr.labels[item.modelLabel] || item.modelLabel }}
            </v-chip>
            <v-icon icon="mdi-arrow-right" size="18" aria-hidden="true" />
            <v-chip color="primary" variant="tonal" rounded="sm" size="small" class="font-mono">
              Öneri: {{ tr.labels[item.suggestedLabel] || item.suggestedLabel || '—' }}
            </v-chip>
          </div>
          <span class="font-mono text-body-2 fs-muted">{{ formatDate(item.createdAt) }}</span>
        </div>

        <div class="fs-tint-box pa-3 text-body-1 mb-3" style="color: var(--ink)">
          {{ item.messageText || 'Mesaj özeti bulunmuyor' }}
        </div>

        <p v-if="item.note" class="text-body-2 fs-muted mb-4">
          <strong>Kullanıcı Notu:</strong> {{ item.note }}
        </p>

        <div class="d-flex flex-wrap justify-end ga-3">
          <v-btn
            color="error"
            variant="outlined"
            rounded="sm"
            class="tap-target"
            prepend-icon="mdi-close"
            :loading="adminStore.reviewingId === item.id"
            data-testid="feedback-reject-btn"
            @click="openConfirm(item, 'rejected')"
          >
            Reddet
          </v-btn>
          <v-btn
            color="success"
            variant="flat"
            rounded="sm"
            class="tap-target"
            prepend-icon="mdi-check"
            :loading="adminStore.reviewingId === item.id"
            data-testid="feedback-approve-btn"
            @click="openConfirm(item, 'approved')"
          >
            Onayla
          </v-btn>
        </div>
      </v-card>

      <div v-if="totalPages > 1" class="d-flex justify-center mt-2">
        <v-pagination
          :model-value="adminStore.feedbackPage"
          :length="totalPages"
          :total-visible="5"
          @update:model-value="adminStore.fetchPendingFeedback"
        />
      </div>
    </div>

    <ConfirmDialog
      v-model="dialogOpen"
      :title="
        pendingAction?.status === 'approved' ? 'Geri bildirimi onayla' : 'Geri bildirimi reddet'
      "
      :confirm-text="pendingAction?.status === 'approved' ? 'Onayla' : 'Reddet'"
      :confirm-color="pendingAction?.status === 'approved' ? 'success' : 'error'"
      :loading="Boolean(adminStore.reviewingId)"
      @confirm="confirmReview"
    >
      <template v-if="pendingAction?.status === 'approved'">
        Bu geri bildirimi onayladığınızda örnek yeniden eğitim havuzuna eklenecektir. Devam etmek
        istiyor musunuz?
      </template>
      <template v-else-if="pendingAction">
        Bu geri bildirimi reddetmek istediğinize emin misiniz? Kayıt bekleme listesinden
        kaldırılacaktır.
      </template>
    </ConfirmDialog>
  </div>
</template>
