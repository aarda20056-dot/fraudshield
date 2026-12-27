<script setup>
import { computed, nextTick, ref } from 'vue'
import { useAnalysisStore } from '@/stores/analysis.js'
import ErrorBox from '@/components/ErrorBox.vue'
import ResultCard from '@/components/ResultCard.vue'
import ShieldBuddy from '@/components/ShieldBuddy.vue'
import TechnicalDetailPanel from '@/components/TechnicalDetailPanel.vue'
import ComplaintConfirmDialog from '@/components/ComplaintConfirmDialog.vue'
import { TRY_SAMPLES } from '@/components/landing/landingSamples.js'
import tr from '@/locales/tr.js'

const analysisStore = useAnalysisStore()

const text = ref('')
const sender = ref('')
const channel = ref('sms')
const validationError = ref('')
const clipboardHint = ref('')
const complaintDialogOpen = ref(false)

const channelOptions = [
  { title: tr.channels.sms, value: 'sms', icon: 'mdi-message-text-outline' },
  { title: tr.channels.whatsapp, value: 'whatsapp', icon: 'mdi-whatsapp' },
  { title: tr.channels.email, value: 'email', icon: 'mdi-email-outline' },
]
const outcome = ref(null)
const form = ref(null)

const analysisAnnouncement = computed(() => {
  const res = analysisStore.result
  if (!res) return ''
  const riskLabel = tr.riskLevels[res.riskLevel]?.label || res.riskLevel
  const typeLabel = tr.labels[res.label] || res.label
  return `Analiz sonucu: ${riskLabel}, risk puanı ${res.riskScore} / 100. Mesaj türü: ${typeLabel}.`
})

function useSample(sample) {
  analysisStore.reset()
  text.value = sample.text
  sender.value = sample.sender
  channel.value = sample.channel
  validationError.value = ''
  clipboardHint.value = ''
  if ((form.value?.$el.getBoundingClientRect().top ?? 0) < 0) {
    form.value.$el.scrollIntoView?.({ behavior: 'smooth' })
  }
}

/** Dar ekranda sonuç formun altında kalır; kullanıcı aramasın diye oraya kaydırılır. */
async function revealOutcome() {
  await nextTick()
  const top = outcome.value?.getBoundingClientRect().top ?? 0
  if (top > window.innerHeight * 0.6) outcome.value.scrollIntoView?.({ behavior: 'smooth' })
}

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

  void revealOutcome()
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
    <header class="fs-ask">
      <h1>
        <span>Tıklamadan</span> <span>önce</span>{{ ' ' }}
        <em><span>buraya</span> <span>yapıştırın.</span></em>
      </h1>
      <p>
        Şüphelendiğiniz SMS, WhatsApp veya <span class="text-no-wrap">e-posta</span> mesajının
        riskini birlikte kontrol edelim.
      </p>
    </header>

    <div class="fs-stage">
      <v-form ref="form" class="fs-stage-in" @submit.prevent="submitAnalysis">
        <fieldset id="analyze-channel" class="fs-channels" :disabled="analysisStore.loading">
          <legend class="fs-field-label">Mesaj nereden geldi?</legend>
          <label v-for="option in channelOptions" :key="option.value" class="fs-channel">
            <input v-model="channel" type="radio" name="analyze-channel" :value="option.value" />
            <span>
              <v-icon :icon="option.icon" size="20" aria-hidden="true" />
              {{ option.title }}
            </span>
          </label>
        </fieldset>

        <div>
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
            <label for="analyze-text" class="fs-field-label mb-0">Şüpheli mesaj metni</label>
            <v-btn
              variant="text"
              color="primary"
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

          <div class="fs-scan" :class="{ 'fs-scan--on': analysisStore.loading }">
            <v-textarea
              id="analyze-text"
              v-model="text"
              rows="5"
              :maxlength="2000"
              counter="2000"
              placeholder="Örn: Sayın müşterimiz, hesabınız bloke edilmiştir. Şifrenizi doğrulamak için..."
              :disabled="analysisStore.loading"
              :error-messages="validationError ? [validationError] : []"
              class="fs-bubble"
            />
          </div>
        </div>

        <div>
          <label for="analyze-sender" class="fs-field-label">
            Gönderen numara veya adres <span class="fs-muted">isteğe bağlı</span>
          </label>
          <v-text-field
            id="analyze-sender"
            v-model="sender"
            placeholder="Örn: +905550000123 veya kargo@ornek.com"
            :disabled="analysisStore.loading"
            hide-details="auto"
          />
        </div>

        <v-btn
          type="submit"
          color="primary"
          size="x-large"
          rounded="sm"
          block
          class="mt-1"
          append-icon="mdi-arrow-right"
          :loading="analysisStore.loading"
          :disabled="analysisStore.loading"
        >
          {{ analysisStore.loading ? 'Mesajınız inceleniyor…' : tr.buttons.checkMessage }}
        </v-btn>
      </v-form>

      <section ref="outcome" class="fs-stage-out" aria-label="Sonuç">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class="d-sr-only"
          data-testid="analysis-status-announcement"
        >
          {{ analysisAnnouncement }}
        </div>

        <div v-if="analysisStore.loading" class="fs-wait" data-testid="analysis-progress">
          <ShieldBuddy mood="reading" />
          <h2 class="fs-section-heading">Mesajınızı okuyoruz</h2>
          <ul>
            <li v-for="(label, key, index) in tr.steps" :key="key" :style="{ '--i': index }">
              <i aria-hidden="true" />{{ label }}
            </li>
          </ul>
        </div>

        <ErrorBox
          v-else-if="analysisStore.error"
          :message="analysisStore.error.message"
          :request-id="analysisStore.error.requestId || ''"
          @retry="submitAnalysis"
        />

        <template v-else-if="analysisStore.result">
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

        <div v-else class="fs-idle">
          <div class="fs-welcome">
            <svg class="fs-gauge" viewBox="0 0 240 132" aria-hidden="true">
              <path class="fs-gauge-low" d="M20 120A100 100 0 0 1 66.4 35.6" />
              <path class="fs-gauge-medium" d="M75.8 30.3A100 100 0 0 1 164.2 30.3" />
              <path class="fs-gauge-high" d="M173.6 35.6A100 100 0 0 1 220 120" />
            </svg>
            <ShieldBuddy />
          </div>
          <h2 class="fs-section-heading">Sonuç burada görünecek</h2>
          <p class="fs-muted">
            Mesajı kutuya yapıştırıp “{{ tr.buttons.checkMessage }}” düğmesine basın. Ne kadar
            riskli olduğunu ve ne yapmanız gerektiğini söyleyelim.
          </p>
          <v-btn
            variant="outlined"
            rounded="sm"
            data-testid="analyze-sample"
            @click="useSample(TRY_SAMPLES[0])"
          >
            Örnek bir mesajla dene
          </v-btn>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.fs-ask {
  max-width: 46rem;
  margin: 0 auto clamp(1.5rem, 3vw, 2.25rem);
  text-align: center;
}

.fs-ask h1 {
  font-size: 2.7rem;
  font-weight: 400;
  letter-spacing: -0.035em;
  line-height: 1.06;
  text-wrap: balance;
}

.fs-ask h1 em {
  font-style: normal;
  color: var(--navy);
}

.fs-ask p {
  margin: 0.9rem auto 0;
  color: var(--ink-2);
  font-size: var(--fs-5);
  line-height: 1.55;
  text-wrap: pretty;
}

.fs-stage {
  display: grid;
  grid-template-columns: minmax(0, 0.86fr) minmax(0, 1fr);
  border-radius: var(--r-2xl);
  background: var(--tint);
  box-shadow: var(--ring), var(--e3);
}

.fs-stage-in {
  position: sticky;
  top: 68px;
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  padding: clamp(1.1rem, 2.4vw, 1.75rem);
}

.fs-stage-out {
  min-width: 0;
  padding: clamp(1.1rem, 2.4vw, 1.75rem);
  border-left: 1px solid var(--rule);
  border-radius: 0 var(--r-2xl) var(--r-2xl) 0;
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  scroll-margin-top: 5rem;
}

.fs-field-label {
  display: block;
  margin-bottom: 0.55rem;
  font-size: var(--fs-4);
  font-weight: 500;
  color: var(--ink);
}

.fs-field-label span {
  font-weight: 400;
}

.fs-channels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  padding: 0;
  border: 0;
}

.fs-channels legend {
  padding: 0;
}

.fs-channel {
  position: relative;
  cursor: pointer;
}

.fs-channel input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: inherit;
}

.fs-channel span {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 50px;
  padding: 0 0.4rem;
  border-radius: var(--r-lg);
  box-shadow: var(--ring);
  color: var(--ink-2);
  font-size: var(--fs-3);
  font-weight: 500;
  transition:
    background-color var(--t-fast) var(--ease-ui),
    box-shadow var(--t-fast) var(--ease-ui);
}

.fs-channel:hover span {
  box-shadow: var(--ring-3);
}

.fs-channel input:checked + span {
  background: var(--navy-soft);
  box-shadow: inset 0 0 0 1px var(--navy);
  color: var(--ink);
}

.fs-channel input:checked + span .v-icon {
  color: var(--navy);
}

.fs-channel input:focus-visible + span {
  outline: 3px solid var(--navy);
  outline-offset: 2px;
}

.fs-channels:disabled {
  opacity: 0.55;
}

.fs-bubble :deep(.v-field) {
  background: var(--surface);
  border-radius: var(--r-2xl) var(--r-2xl) var(--r-2xl) var(--r-xs);
}

.fs-bubble :deep(textarea) {
  line-height: 1.6;
}

.fs-idle {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding-block: 1.5rem;
  text-align: center;
}

.fs-idle p {
  margin: 0.6rem 0 1.6rem;
  max-width: 27rem;
  line-height: 1.6;
  text-wrap: pretty;
}

.fs-welcome {
  position: relative;
  width: min(19rem, 88%);
  margin-bottom: 1.5rem;
}

.fs-welcome .fs-buddy {
  width: 74%;
  margin: -58% auto 0;
}

.fs-gauge {
  display: block;
  width: 100%;
  fill: none;
  stroke-width: 7;
  stroke-linecap: round;
}

.fs-gauge-low {
  stroke: var(--green-700);
}

.fs-gauge-medium {
  stroke: var(--amber-700);
}

.fs-gauge-high {
  stroke: var(--red-700);
}

.fs-wait {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.9rem;
  height: 100%;
}

.fs-wait .fs-buddy {
  width: 8rem;
  margin-inline: auto;
}

.fs-wait h2 {
  text-align: center;
}

.fs-wait ul {
  display: grid;
  gap: 0.45rem;
  padding: 0;
  list-style: none;
}

.fs-wait li {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  min-height: 46px;
  padding: 0 1.1rem;
  border-radius: var(--r-lg);
  box-shadow: var(--ring);
  color: var(--ink-2);
}

.fs-wait i {
  width: 0.6rem;
  height: 0.6rem;
  background: var(--navy);
}

.fs-scan {
  position: relative;
}

.fs-ask h1 span {
  display: inline-block;
}

@media (prefers-reduced-motion: no-preference) {
  .fs-ask h1 span {
    animation: fs-sharpen 0.9s var(--ease) backwards;
  }

  .fs-ask h1 span:nth-child(2) {
    animation-delay: 0.08s;
  }

  .fs-ask h1 em span {
    animation-delay: 0.16s;
  }

  .fs-ask h1 em span:last-child {
    animation-delay: 0.24s;
  }

  .fs-ask p {
    animation: fs-sharpen 0.8s var(--ease) 0.3s backwards;
  }

  .fs-stage {
    animation: fs-rise 0.8s var(--ease) 0.18s backwards;
  }

  .fs-gauge path {
    stroke-dasharray: 110;
    animation:
      fs-gauge-draw 0.8s var(--ease) backwards,
      fs-gauge-glow 4.5s var(--ease-ui) 1.6s infinite;
  }

  .fs-gauge-low {
    animation-delay: 0.45s, 1.6s;
  }

  .fs-gauge path.fs-gauge-medium {
    animation-delay: 0.6s, 2.1s;
  }

  .fs-gauge path.fs-gauge-high {
    animation-delay: 0.75s, 2.6s;
  }

  .fs-wait li {
    position: relative;
    overflow: hidden;
    animation: fs-rise 0.4s var(--ease) backwards;
    animation-delay: calc(var(--i) * 0.05s);
  }

  .fs-wait li::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent, var(--navy-soft), transparent);
    transform: translateX(-100%);
    animation: fs-sweep 1.3s var(--ease-ui) infinite;
    animation-delay: calc(var(--i) * 0.14s);
  }

  .fs-wait i {
    animation: fs-wait 1.3s var(--ease-ui) infinite;
    animation-delay: calc(var(--i) * 0.14s);
  }

  /* okuma ışığı mesajın üstünden geçer */
  .fs-scan--on::after {
    content: '';
    position: absolute;
    inset: 0 0 1.5rem;
    pointer-events: none;
    background: linear-gradient(transparent, var(--navy-soft) 90%, var(--navy) 98%, transparent) 0
      0 / 100% 45% no-repeat;
    animation: fs-beam 1.1s ease-in-out infinite alternate;
  }
}

@keyframes fs-gauge-draw {
  from {
    stroke-dashoffset: 110;
    stroke-opacity: 0;
  }
}

@keyframes fs-gauge-glow {
  0%,
  45%,
  100% {
    stroke-opacity: 1;
  }

  20% {
    stroke-opacity: 0.35;
  }
}

@keyframes fs-wait {
  0%,
  60%,
  100% {
    opacity: 0.22;
  }

  25% {
    opacity: 1;
  }
}

@keyframes fs-sweep {
  70%,
  100% {
    transform: translateX(100%);
  }
}

@keyframes fs-beam {
  from {
    background-position: 0 -40%;
  }

  to {
    background-position: 0 125%;
  }
}

@media (max-width: 960px) {
  .fs-stage {
    grid-template-columns: minmax(0, 1fr);
  }

  .fs-stage-in {
    position: static;
    scroll-margin-top: 5rem;
  }

  .fs-stage-out {
    border-left: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0 0 var(--r-2xl) var(--r-2xl);
  }
}

/* alçak ekran (dizüstü): sayfa kaydırmadan sığsın */
@media (min-width: 961px) and (max-height: 860px) {
  .fs-ask {
    margin-bottom: 1.1rem;
  }

  .fs-ask h1 {
    font-size: 2.15rem;
  }

  .fs-ask p {
    margin-top: 0.35rem;
    font-size: var(--fs-4);
  }

  .fs-stage-in {
    gap: 0.7rem;
    padding: 1.15rem 1.5rem 1.25rem;
  }

  .fs-stage-out {
    padding: 1.25rem 1.5rem;
  }

  .fs-field-label {
    margin-bottom: 0.4rem;
  }

  .fs-channel span {
    min-height: 44px;
  }

  .fs-bubble :deep(textarea) {
    height: clamp(4.75rem, 100dvh - 33rem, 10rem);
  }

  .fs-idle {
    padding-block: 0;
  }

  .fs-idle p {
    margin: 0.4rem 0 1rem;
  }

  .fs-welcome {
    width: min(19rem, 88%, 36dvh);
    margin-bottom: 1rem;
  }

  .fs-wait {
    gap: 0.6rem;
  }

  .fs-wait .fs-buddy {
    width: 6.5rem;
  }

  .fs-wait li {
    min-height: 40px;
  }
}

@media (max-width: 600px) {
  .fs-ask {
    text-align: left;
  }

  .fs-ask h1 {
    font-size: 2rem;
  }

  .fs-channel span {
    flex-direction: column;
    gap: 0.25rem;
    min-height: 66px;
    font-size: var(--fs-2);
  }
}
</style>
