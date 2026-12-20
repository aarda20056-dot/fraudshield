<script setup>
import { computed, onMounted, ref } from 'vue'
import { useEducationStore } from '@/stores/education.js'
import RiskIndicator from '@/components/RiskIndicator.vue'
import HighlightedText from '@/components/HighlightedText.vue'
import LinkResultList from '@/components/LinkResultList.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  result: { type: Object, required: true },
  messageText: { type: String, default: '' },
  sender: { type: String, default: '' },
  showNewButton: { type: Boolean, default: false },
  feedbackLoading: { type: Boolean, default: false },
  feedbackSubmitted: { type: Boolean, default: false },
  feedbackError: { type: Object, default: null },
  onSubmitFeedback: { type: Function, required: true },
})

const emit = defineEmits(['report', 'new-analysis'])
const educationStore = useEducationStore()

const feedbackDialogOpen = ref(false)
const suggestedLabel = ref('normal')
const feedbackNote = ref('')

const labelText = computed(() => tr.labels[props.result.label] || props.result.label)

const learnRoute = computed(() => {
  const triggers = props.result?.triggers || []
  for (const trigger of triggers) {
    const slug = educationStore.findSlugByCategory(trigger?.category)
    if (slug) return `/education/${slug}`
  }
  return '/education'
})

onMounted(() => {
  if (educationStore.items.length === 0) {
    void educationStore.fetchList()
  }
})

const labelOptions = [
  { title: tr.labels.normal, value: 'normal' },
  { title: tr.labels.advertisement, value: 'advertisement' },
  { title: tr.labels.fraud, value: 'fraud' },
]

async function sendCorrectFeedback() {
  try {
    await props.onSubmitFeedback(props.result.id, { isCorrect: true })
  } catch {
    // Hata mesajı üst bileşen tarafından feedbackError prop'u ile gösterilir.
  }
}

function openWrongDialog() {
  suggestedLabel.value = props.result.label === 'fraud' ? 'normal' : 'fraud'
  feedbackNote.value = ''
  feedbackDialogOpen.value = true
}

async function sendWrongFeedback() {
  try {
    await props.onSubmitFeedback(props.result.id, {
      isCorrect: false,
      suggestedLabel: suggestedLabel.value,
      ...(feedbackNote.value.trim() ? { note: feedbackNote.value.trim() } : {}),
    })
    feedbackDialogOpen.value = false
  } catch {
    // Hata diyaloğun içinde görünür kalsın diye pencereyi açık bırak.
  }
}
</script>

<template>
  <v-card variant="outlined" class="pa-5 pa-md-6" role="status">
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-4">
      <div>
        <span class="text-body-2 text-secondary d-block">Mesaj Türü</span>
        <h2 class="text-h5 font-weight-bold">{{ labelText }}</h2>
      </div>
      <v-btn
        variant="outlined"
        color="primary"
        prepend-icon="mdi-book-open-variant"
        :to="learnRoute"
        data-testid="learn-scam-link"
      >
        {{ tr.buttons.learnScamType }}
      </v-btn>
    </div>

    <RiskIndicator :risk-level="result.riskLevel" :risk-score="result.riskScore" class="mb-4" />

    <v-alert
      v-if="result.familyNotified"
      type="info"
      variant="tonal"
      border="start"
      icon="mdi-account-group"
      class="mb-4 font-weight-bold"
    >
      Ailenize haber verildi. Güvenliğiniz için aile koruyucularınıza bildirim gönderildi.
    </v-alert>

    <HighlightedText
      v-if="messageText"
      :text="messageText"
      :triggers="result.triggers || []"
      class="mb-4"
    />

    <LinkResultList :links="result.links || []" class="mb-4" />

    <div
      v-if="result.recommendations && result.recommendations.length"
      class="pa-4 rounded-lg mb-5"
      style="background-color: #dbeafe; color: #1e3a8a"
    >
      <h3 class="text-subtitle-1 font-weight-bold mb-2">
        <v-icon icon="mdi-lightbulb-on-outline" class="mr-1" aria-hidden="true" />
        Ne yapmalıyım?
      </h3>
      <ul class="pl-5 mb-0 text-body-1">
        <li v-for="(rec, idx) in result.recommendations" :key="idx" class="mb-1">
          {{ rec }}
        </li>
      </ul>
    </div>

    <ErrorBox
      v-if="feedbackError && !feedbackDialogOpen"
      :message="feedbackError.message"
      :request-id="feedbackError.requestId || ''"
      :show-retry="false"
    />

    <div class="d-flex flex-wrap align-center ga-3">
      <v-btn
        color="error"
        variant="flat"
        prepend-icon="mdi-alert-circle-outline"
        @click="emit('report')"
      >
        {{ tr.buttons.reportComplaint }}
      </v-btn>

      <template v-if="!feedbackSubmitted">
        <v-btn
          color="success"
          variant="outlined"
          prepend-icon="mdi-thumb-up-outline"
          :loading="feedbackLoading"
          @click="sendCorrectFeedback"
        >
          {{ tr.buttons.correctResult }}
        </v-btn>
        <v-btn
          color="secondary"
          variant="outlined"
          prepend-icon="mdi-thumb-down-outline"
          :disabled="feedbackLoading"
          @click="openWrongDialog"
        >
          {{ tr.buttons.wrongResult }}
        </v-btn>
      </template>

      <v-chip
        v-else
        color="success"
        prepend-icon="mdi-check"
        variant="tonal"
        class="font-weight-bold px-4"
        style="min-height: 48px"
      >
        {{ tr.buttons.feedbackSubmitted }}
      </v-chip>

      <v-spacer />

      <v-btn
        v-if="showNewButton"
        color="primary"
        variant="outlined"
        prepend-icon="mdi-plus"
        @click="emit('new-analysis')"
      >
        {{ tr.buttons.newAnalysis }}
      </v-btn>
    </div>

    <v-dialog v-model="feedbackDialogOpen" max-width="520">
      <v-card class="pa-3">
        <v-card-title class="text-h6 font-weight-bold">Sonucu Düzelt</v-card-title>
        <v-card-text>
          <ErrorBox
            v-if="feedbackError"
            :message="feedbackError.message"
            :request-id="feedbackError.requestId || ''"
            :show-retry="false"
            class="mb-4"
          />
          <div class="mb-4">
            <label for="fb-label" class="d-block font-weight-bold mb-2"> Sizce bu mesaj ne? </label>
            <v-select
              id="fb-label"
              v-model="suggestedLabel"
              :items="labelOptions"
              item-title="title"
              item-value="value"
              hide-details="auto"
            />
          </div>
          <div>
            <label for="fb-note" class="d-block font-weight-bold mb-2">
              Ek notunuz (isteğe bağlı)
            </label>
            <v-textarea
              id="fb-note"
              v-model="feedbackNote"
              rows="3"
              placeholder="Neden farklı düşündüğünüzü kısaca yazabilirsiniz..."
              hide-details="auto"
            />
          </div>
        </v-card-text>
        <v-card-actions class="d-flex justify-end ga-2 pa-4">
          <v-btn variant="outlined" :disabled="feedbackLoading" @click="feedbackDialogOpen = false">
            {{ tr.buttons.cancel }}
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="feedbackLoading"
            @click="sendWrongFeedback"
          >
            Gönder
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
