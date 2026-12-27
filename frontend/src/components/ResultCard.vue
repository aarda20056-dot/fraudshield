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

const riskLabelText = computed(
  () => tr.riskLevels[props.result.riskLevel]?.label || props.result.riskLevel
)

const summaryAnnouncement = computed(
  () =>
    `Analiz tamamlandı. ${riskLabelText.value}, puan ${props.result.riskScore} / 100. Mesaj türü: ${labelText.value}.`
)

const triggerCategories = computed(() => [
  ...new Set((props.result?.triggers || []).map((t) => t?.category).filter(Boolean)),
])

const learnRoute = computed(() => {
  for (const cat of triggerCategories.value) {
    const slug = educationStore.findSlugByCategory(cat)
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
  <v-card class="fs-result-card">
    <div class="sr-only" aria-live="polite" aria-atomic="true">
      {{ summaryAnnouncement }}
    </div>

    <RiskIndicator :risk-level="result.riskLevel" :risk-score="result.riskScore" class="mb-6">
      <template #title>
        <div class="d-flex flex-wrap align-center justify-space-between ga-3 mt-4">
          <h2 class="fs-result-title">Mesaj Türü: {{ labelText }}</h2>
          <v-btn
            v-if="result.riskLevel !== 'low'"
            variant="outlined"
            color="primary"
            size="small"
            rounded="sm"
            prepend-icon="mdi-book-open-variant"
            :to="learnRoute"
            class="fs-learn-btn"
            data-testid="learn-scam-link"
          >
            {{ tr.buttons.learnScamType }}
          </v-btn>
        </div>
      </template>
    </RiskIndicator>

    <div v-if="result.familyNotified" class="fs-family-notice mb-4">
      <v-icon
        icon="mdi-account-group"
        size="20"
        style="color: var(--navy)"
        class="flex-shrink-0"
        aria-hidden="true"
      />
      <span
        >Ailenize haber verildi. Güvenliğiniz için aile koruyucularınıza bildirim gönderildi.</span
      >
    </div>

    <HighlightedText
      v-if="messageText"
      :text="messageText"
      :triggers="result.triggers || []"
      :class="triggerCategories.length ? 'mb-3' : 'mb-6'"
    />

    <div v-if="triggerCategories.length" class="d-flex flex-wrap ga-2 mb-6">
      <span v-for="category in triggerCategories" :key="category" class="fs-trigger-chip">
        <i class="fs-trigger-dot" aria-hidden="true" />
        {{ tr.categories[category] || category }}
      </span>
    </div>

    <LinkResultList :links="result.links || []" class="mb-6" />

    <div v-if="result.recommendations && result.recommendations.length" class="fs-rec-box mb-6">
      <h3 class="fs-part-title">Ne yapmalıyım?</h3>
      <ul class="fs-rec-list mb-0">
        <li v-for="(rec, idx) in result.recommendations" :key="idx">
          <v-icon
            icon="mdi-check"
            size="18"
            style="color: var(--navy)"
            class="mt-1 flex-shrink-0"
            aria-hidden="true"
          />
          <span>{{ rec }}</span>
        </li>
      </ul>
    </div>

    <ErrorBox
      v-if="feedbackError && !feedbackDialogOpen"
      :message="feedbackError.message"
      :request-id="feedbackError.requestId || ''"
      :show-retry="false"
    />

    <div class="d-flex flex-wrap align-center ga-2 pt-5" style="border-top: 1px solid var(--rule)">
      <v-btn
        :color="result.riskLevel === 'low' ? undefined : 'error'"
        :variant="result.riskLevel === 'low' ? 'outlined' : 'flat'"
        rounded="sm"
        prepend-icon="mdi-alert-circle-outline"
        @click="emit('report')"
      >
        {{ tr.buttons.reportComplaint }}
      </v-btn>

      <template v-if="!feedbackSubmitted">
        <v-btn
          variant="outlined"
          rounded="sm"
          prepend-icon="mdi-thumb-up-outline"
          :loading="feedbackLoading"
          @click="sendCorrectFeedback"
        >
          {{ tr.buttons.correctResult }}
        </v-btn>

        <v-btn
          variant="outlined"
          rounded="sm"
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
        rounded="sm"
        class="font-weight-bold px-4"
        style="min-height: 48px"
      >
        {{ tr.buttons.feedbackSubmitted }}
      </v-chip>

      <v-spacer />

      <v-btn
        v-if="showNewButton"
        color="primary"
        variant="text"
        rounded="sm"
        prepend-icon="mdi-plus"
        @click="emit('new-analysis')"
      >
        {{ tr.buttons.newAnalysis }}
      </v-btn>
    </div>

    <v-dialog v-model="feedbackDialogOpen" max-width="520">
      <v-card class="fs-dialog-card">
        <v-card-title class="fs-dialog-title px-5 py-4">Sonucu Düzelt</v-card-title>
        <v-card-text class="px-5 py-4">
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
        <v-card-actions class="fs-dialog-actions d-flex justify-end ga-2 px-5 py-4">
          <v-btn
            variant="outlined"
            rounded="sm"
            :disabled="feedbackLoading"
            @click="feedbackDialogOpen = false"
          >
            {{ tr.buttons.cancel }}
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            rounded="sm"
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

<style scoped>
.fs-learn-btn {
  height: auto !important;
  min-height: 44px;
  padding-block: 0.4rem;
}

.fs-learn-btn :deep(.v-btn__content) {
  white-space: normal;
  text-align: left;
}

.fs-result-card {
  background: transparent;
  color: var(--ink);
  box-shadow: none;
  border-radius: 0;
  overflow: visible;
}

.fs-result-title {
  font-size: var(--fs-5);
  font-weight: 500;
  line-height: 1.25;
  color: var(--ink);
}

.fs-family-notice {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: var(--r-lg);
  background: var(--navy-soft);
  border: 1px solid color-mix(in srgb, var(--navy) 32%, transparent);
  color: var(--ink);
  font-weight: 500;
  font-size: var(--fs-3);
}

.fs-trigger-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.7rem;
  border-radius: var(--r-md);
  background: var(--tint);
  border: 1px solid var(--rule);
  color: var(--ink-2);
  font-size: var(--fs-2);
  font-weight: 500;
}

.fs-trigger-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--amber-700);
  flex: none;
}

.fs-rec-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.fs-rec-list li {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  color: var(--ink-2);
  font-size: var(--fs-5);
  line-height: 1.5;
}

.fs-dialog-card {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--ring-2), var(--e3);
  border-radius: var(--r-2xl);
}

.fs-dialog-title {
  font-family: var(--f-display);
  font-size: var(--fs-8);
  font-weight: 600;
  color: var(--ink);
  border-bottom: 1px solid var(--rule);
}

.fs-dialog-actions {
  border-top: 1px solid var(--rule);
}

/* karar önce gelir, ayrıntılar sırayla ardından */
@media (prefers-reduced-motion: no-preference) {
  .fs-result-card > :nth-child(n + 3) {
    animation: fs-rise 0.6s var(--ease) backwards;
  }

  .fs-result-card > :nth-child(3) {
    animation-delay: 0.22s;
  }

  .fs-result-card > :nth-child(4) {
    animation-delay: 0.34s;
  }

  .fs-result-card > :nth-child(5) {
    animation-delay: 0.46s;
  }

  .fs-result-card > :nth-child(n + 6) {
    animation-delay: 0.58s;
  }

  .fs-trigger-chip {
    animation: fs-rise 0.5s var(--ease) 0.95s backwards;
  }
}
</style>
