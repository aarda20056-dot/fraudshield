<!-- Giriş ve kayıt sayfalarının yanındaki canlı örnek: demo mesajları sırayla kontrol edilir.
     Sunucuya istek atmaz; veriler tanıtım sayfasındaki örneklerle aynıdır. -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { showcaseMood } from '@/composables/backdrop.js'
import { canAnimate } from '@/composables/motion.js'
import HighlightedText from '@/components/HighlightedText.vue'
import RiskIndicator from '@/components/RiskIndicator.vue'
import ShieldBuddy from '@/components/ShieldBuddy.vue'
import { SHOWCASE_SAMPLES } from '@/components/landing/landingSamples.js'
import tr from '@/locales/tr.js'

const SCAN_AT = 900
const RESULT_AT = 2300
const NEXT_AT = 7600

const index = ref(0)
const phase = ref('result') // arrive | scan | result
const animated = canAnimate()
const playing = ref(animated)
const sample = computed(() => SHOWCASE_SAMPLES[index.value])
const mood = computed(
  () => ({ arrive: 'idle', scan: 'reading' })[phase.value] ?? sample.value.riskLevel
)
let timers = []

function clearTimers() {
  timers.forEach(clearTimeout)
  timers = []
}

function play() {
  clearTimers()
  phase.value = 'arrive'
  timers = [
    setTimeout(() => (phase.value = 'scan'), SCAN_AT),
    setTimeout(() => (phase.value = 'result'), RESULT_AT),
    setTimeout(() => {
      index.value = (index.value + 1) % SHOWCASE_SAMPLES.length
      play()
    }, NEXT_AT),
  ]
}

function toggle() {
  playing.value = !playing.value
  if (playing.value) {
    play()
  } else {
    clearTimers()
    phase.value = 'result'
  }
}

onMounted(() => {
  if (animated) play()
})
watch(mood, (value) => (showcaseMood.value = value), { immediate: true })
onBeforeUnmount(() => {
  clearTimers()
  showcaseMood.value = 'idle'
})
</script>

<template>
  <aside class="fs-show" aria-label="Örnek mesaj kontrolü">
    <div class="fs-show-head">
      <p class="fs-show-title">Şüpheli mesajı yapıştırın, <em>riskini görün.</em></p>
      <ShieldBuddy :mood="mood" />
    </div>

    <div class="fs-show-scene" inert aria-hidden="true">
      <div :key="sample.key" class="fs-show-message">
        <div class="fs-show-from">
          <span>{{ sample.sender }}</span>
          <span>{{ tr.channels[sample.channel] }}</span>
        </div>
        <div class="fs-show-bubble" :class="{ 'fs-show-bubble--scan': phase === 'scan' }">
          <HighlightedText
            :key="phase === 'result' ? 'marked' : 'raw'"
            plain
            :text="sample.text"
            :triggers="phase === 'result' ? sample.triggers : []"
          />
        </div>
      </div>

      <div class="fs-show-outcome">
        <RiskIndicator
          v-if="phase === 'result'"
          :key="sample.key"
          :risk-level="sample.riskLevel"
          :risk-score="sample.riskScore"
        />
        <div v-else class="fs-show-wait" :class="{ 'fs-show-wait--on': phase === 'scan' }">
          <i v-for="n in 3" :key="n" :style="{ '--i': n }" />
        </div>
      </div>
    </div>

    <div class="fs-show-foot">
      <span>Örnek mesajlar, demo verisi</span>
      <button v-if="animated" type="button" class="fs-show-toggle" @click="toggle">
        <v-icon :icon="playing ? 'mdi-pause' : 'mdi-play'" size="18" aria-hidden="true" />
        {{ playing ? 'Durdur' : 'Oynat' }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.fs-show {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  padding: clamp(1.25rem, 3vw, 2.25rem) clamp(1.25rem, 4vw, 3rem);
}

.fs-show-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
}

.fs-show-head .fs-buddy {
  flex: none;
  width: 9.5rem;
  margin: -1rem -0.5rem 0 0;
}

.fs-show-title {
  font-size: 1.9rem;
  letter-spacing: -0.03em;
  line-height: 1.15;
  text-wrap: balance;
}

.fs-show-title em {
  font-style: normal;
  color: var(--navy);
}

.fs-show-scene {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 1rem;
}

.fs-show-message {
  min-height: 11.6rem;
}

.fs-show-from {
  display: flex;
  justify-content: space-between;
  margin-bottom: 0.5rem;
  color: var(--ink-3);
  font-size: var(--fs-3);
}

.fs-show-bubble {
  position: relative;
}

.fs-show-outcome {
  min-height: 10.3rem;
}

.fs-show-wait {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  height: 10.3rem;
  border-radius: var(--r-xl);
  box-shadow: var(--ring);
}

.fs-show-wait i {
  width: 0.6rem;
  height: 0.6rem;
  background: var(--navy);
  opacity: 0.2;
}

.fs-show-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: 44px;
  color: var(--ink-3);
  font-size: var(--fs-3);
}

.fs-show-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 44px;
  padding: 0 0.75rem;
  border: 0;
  border-radius: var(--r-md);
  background: none;
  color: var(--ink-2);
  font: inherit;
  cursor: pointer;
}

.fs-show-toggle:hover {
  background: var(--navy-soft);
  color: var(--ink);
}

/* alçak ekran (dizüstü): sayfa kaydırmadan sığsın */
@media (min-width: 961px) and (max-height: 860px) {
  .fs-show {
    gap: 0.6rem;
    padding-block: 1.1rem 0.6rem;
  }

  .fs-show-head .fs-buddy {
    width: 7.25rem;
    margin-top: 0;
  }

  .fs-show-title {
    font-size: 1.7rem;
  }

  .fs-show-scene {
    gap: 0.6rem;
  }

  .fs-show-message {
    min-height: 11.4rem;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .fs-show-title {
    animation: fs-sharpen 0.9s var(--ease) 0.25s backwards;
  }

  .fs-show-message {
    animation: fs-message-in 0.7s var(--ease) backwards;
  }

  .fs-show-bubble--scan::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(transparent, var(--navy-soft) 88%, var(--navy) 97%, transparent) 0
      0 / 100% 55% no-repeat;
    animation: fs-show-beam 0.7s ease-in-out infinite alternate;
  }

  .fs-show-wait--on i {
    animation: fs-show-dot 0.9s var(--ease-ui) infinite;
    animation-delay: calc(var(--i) * 0.14s);
  }
}

@keyframes fs-message-in {
  from {
    opacity: 0;
    transform: translateY(28px) scale(0.96);
  }
}

@keyframes fs-show-beam {
  from {
    background-position: 0 -90%;
  }

  to {
    background-position: 0 190%;
  }
}

@keyframes fs-show-dot {
  40% {
    opacity: 1;
    transform: scale(1.25);
  }
}
</style>
