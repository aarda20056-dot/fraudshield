<script setup>
import { computed, ref } from 'vue'
import { useAnalysisStore } from '@/stores/analysis.js'
import PageHeader from '@/components/PageHeader.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import ResultCard from '@/components/ResultCard.vue'
import TechnicalDetailPanel from '@/components/TechnicalDetailPanel.vue'
import ComplaintConfirmDialog from '@/components/ComplaintConfirmDialog.vue'
import tr from '@/locales/tr.js'

const analysisStore = useAnalysisStore()

const text = ref('')
const sender = ref('')
const channel = ref('sms')
const validationError = ref('')
const clipboardHint = ref('')
const complaintDialogOpen = ref(false)

const channelOptions = [
  { title: tr.channels.sms, value: 'sms' },
  { title: tr.channels.whatsapp, value: 'whatsapp' },
  { title: tr.channels.email, value: 'email' },
]

const analysisAnnouncement = computed(() => {
  const res = analysisStore.result
  if (!res) return ''
  const riskLabel = tr.riskLevels[res.riskLevel]?.label || res.riskLevel
  const typeLabel = tr.labels[res.label] || res.label
  return `Analiz sonucu: ${riskLabel}, risk puanı ${res.riskScore} / 100. Mesaj türü: ${typeLabel}.`
})

async function pasteFromClipboard() {
  clipboardHint.value = ''
  if (!navigator.clipboard?.readText) {
    clipboardHint.value = 'Tarayıcı pano erişimini desteklemiyor. Mesajı kutuya elle yapıştırın.'
    return
  }
  try {
    const clip = await navigator.clipboard.readText()
    if (clip) {
      text.value = clip.slice(0, 2000)
      validationError.value = ''
    } else {
      clipboardHint.value = 'Panoda metin bulunamadı. Mesajı kutuya elle yapıştırın.'
    }
  } catch {
    clipboardHint.value = 'Pano izni verilmedi. Mesajı kutuya elle yapıştırın.'
  }
}

async function submitAnalysis() {
  validationError.value = ''
  const trimmed = text.value.trim()
  if (trimmed.length < 3) {
    validationError.value = 'Lütfen kontrol edilecek mesaj metnini girin (en az 3 karakter).'
    return
  }
  if (trimmed.length > 2000) {
    validationError.value = 'Mesaj en fazla 2000 karakter olabilir.'
    return
  }

  try {
    await analysisStore.analyze({
      text: trimmed,
      sender: sender.value.trim(),
      channel: channel.value,
    })
  } catch {
    // Error is rendered by ErrorBox from store state
  }
}

function handleNewAnalysis() {
  analysisStore.reset()
  text.value = ''
  sender.value = ''
  channel.value = 'sms'
  validationError.value = ''
  clipboardHint.value = ''
}

function handleReport() {
  complaintDialogOpen.value = true
}
</script>

<template>
  <div>
    <PageHeader
      title="Mesaj Kontrol"
      subtitle="Şüphelendiğiniz SMS, WhatsApp veya e-posta mesajını buraya yapıştırıp risk durumunu kontrol edin."
    />

    <v-card class="fs-surface-card pa-5 pa-md-6 mb-6">
      <div class="fs-mono-label mb-4">Mesaj Analizi · Metin ve Kaynak</div>
      <v-form @submit.prevent="submitAnalysis">
        <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
          <label for="analyze-text" class="font-weight-bold">Şüpheli Mesaj Metni</label>
          <v-btn
            variant="outlined"
            size="small"
            rounded="sm"
            prepend-icon="mdi-content-paste"
            :disabled="analysisStore.loading"
            @click="pasteFromClipboard"
          >
            {{ tr.buttons.pasteFromClipboard }}
          </v-btn>
        </div>

        <v-alert v-if="clipboardHint" type="info" variant="tonal" class="mb-3">
          {{ clipboardHint }}
        </v-alert>

        <v-textarea
          id="analyze-text"
          v-model="text"
          rows="6"
          :maxlength="2000"
          counter="2000"
          placeholder="Örn: Sayın müşterimiz, hesabınız bloke edilmiştir. Şifrenizi doğrulamak için..."
          :disabled="analysisStore.loading"
          :error-messages="validationError ? [validationError] : []"
          class="mb-4"
        />

        <v-row class="mb-4">
          <v-col cols="12" md="6">
            <label for="analyze-sender" class="d-block font-weight-bold mb-2">
              Gönderen Numara veya Adres (isteğe bağlı)
            </label>
            <v-text-field
              id="analyze-sender"
              v-model="sender"
              placeholder="Örn: +905550000123 veya kargo@ornek.com"
              :disabled="analysisStore.loading"
              hide-details="auto"
            />
          </v-col>

          <v-col cols="12" md="6">
            <label for="analyze-channel" class="d-block font-weight-bold mb-2">
              Mesaj nereden geldi?
            </label>
            <v-select
              id="analyze-channel"
              v-model="channel"
              :items="channelOptions"
              item-title="title"
              item-value="value"
              :disabled="analysisStore.loading"
              hide-details="auto"
            />
          </v-col>
        </v-row>

        <div class="pt-4" style="border-top: 1px solid var(--rule)">
          <v-btn
            type="submit"
            color="primary"
            size="large"
            rounded="sm"
            block
            :loading="analysisStore.loading"
            :disabled="analysisStore.loading"
          >
            {{ analysisStore.loading ? 'Mesajınız inceleniyor…' : tr.buttons.checkMessage }}
          </v-btn>
        </div>
      </v-form>
    </v-card>

    <ErrorBox
      v-if="analysisStore.error"
      :message="analysisStore.error.message"
      :request-id="analysisStore.error.requestId || ''"
      @retry="submitAnalysis"
    />

    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      class="d-sr-only"
      data-testid="analysis-status-announcement"
    >
      {{ analysisAnnouncement }}
    </div>

    <template v-if="analysisStore.result">
      <ResultCard
        :result="analysisStore.result"
        :message-text="analysisStore.analyzedText"
        :sender="analysisStore.analyzedSender"
        :show-new-button="true"
        :feedback-loading="analysisStore.feedbackLoading"
        :feedback-submitted="analysisStore.feedbackSubmitted"
        :feedback-error="analysisStore.feedbackError"
        :on-submit-feedback="analysisStore.submitFeedback"
        @report="handleReport"
        @new-analysis="handleNewAnalysis"
      />

      <TechnicalDetailPanel mode="analysis" :analysis="analysisStore.result" />

      <ComplaintConfirmDialog
        v-model="complaintDialogOpen"
        :message-id="analysisStore.result.id"
        :sender="analysisStore.analyzedSender"
        :message-preview="analysisStore.analyzedText.slice(0, 140)"
      />
    </template>
  </div>
</template>
