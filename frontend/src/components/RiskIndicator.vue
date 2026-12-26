<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { canAnimate } from '@/composables/motion.js'
import tr from '@/locales/tr.js'

const RING_LENGTH = 264

const props = defineProps({
  riskLevel: { type: String, required: true },
  riskScore: { type: Number, required: true },
  compact: { type: Boolean, default: false },
})

const LEVEL_COLORS = {
  low: 'success',
  medium: 'warning',
  high: 'error',
}

const info = computed(() => tr.riskLevels[props.riskLevel] || tr.riskLevels.medium)
const progressColor = computed(() => LEVEL_COLORS[props.riskLevel] || 'warning')
const normalizedLevel = computed(() =>
  ['low', 'medium', 'high'].includes(props.riskLevel) ? props.riskLevel : 'medium'
)
const clampedScore = computed(() => Math.min(100, Math.max(0, Number(props.riskScore) || 0)))
const ringOffset = computed(() => RING_LENGTH - (RING_LENGTH * clampedScore.value) / 100)

// Halka çizilirken puan da sayar. Ekran okuyucu yalnız son puanı görür.
const shownScore = ref(props.riskScore)
const COUNT_MS = 1100
let frame = 0

function countUp() {
  cancelAnimationFrame(frame)
  if (props.compact || !canAnimate()) {
    shownScore.value = props.riskScore
    return
  }
  const start = performance.now()
  const step = (now) => {
    const progress = Math.min(1, Math.max(0, (now - start) / COUNT_MS))
    shownScore.value = Math.round(props.riskScore * (1 - (1 - progress) ** 4))
    if (progress < 1) frame = requestAnimationFrame(step)
  }
  shownScore.value = 0
  frame = requestAnimationFrame(step)
}

onMounted(countUp)
watch(() => props.riskScore, countUp)
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <span
    v-if="compact"
    class="fs-risk-pill"
    :class="`fs-risk--${normalizedLevel}`"
    :data-risk-level="normalizedLevel"
  >
    <v-icon :icon="info.icon" size="16" aria-hidden="true" />
    <span>{{ info.label }}</span>
    <span class="fs-num">({{ riskScore }})</span>
  </span>

  <output
    v-else
    class="fs-risk-banner"
    :class="`fs-risk--${normalizedLevel}`"
    :data-risk-level="normalizedLevel"
  >
    <div class="fs-risk-main">
      <div class="fs-risk-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle class="fs-risk-ring-track" cx="50" cy="50" r="42" />
          <circle
            class="fs-risk-ring-val"
            cx="50"
            cy="50"
            r="42"
            :style="{ strokeDashoffset: ringOffset }"
          />
        </svg>
        <div class="fs-risk-ring-label">
          <span class="d-sr-only">{{ riskScore }} / 100</span>
          <span class="fs-risk-score-num" aria-hidden="true">{{ shownScore }}</span>
          <small aria-hidden="true">/ 100</small>
        </div>
      </div>

      <div class="fs-risk-copy">
        <span class="fs-risk-level">
          <v-icon :icon="info.icon" size="26" aria-hidden="true" />
          {{ info.label }}
        </span>
        <p class="fs-risk-sentence">{{ info.sentence }}</p>
        <slot name="title" />
      </div>
    </div>

    <v-progress-linear
      :model-value="clampedScore"
      :color="progressColor"
      height="3"
      class="fs-risk-edge"
      :aria-label="`Risk puanı 100 üzerinden ${riskScore}`"
    />
  </output>
</template>

<style scoped>
.fs-risk--high {
  --lv: var(--red-700);
  --lv-bg: var(--red-soft);
  --lv-line: var(--red-line);
}

.fs-risk--medium {
  --lv: var(--amber-700);
  --lv-bg: var(--amber-soft);
  --lv-line: var(--amber-line);
}

.fs-risk--low {
  --lv: var(--green-700);
  --lv-bg: var(--green-soft);
  --lv-line: color-mix(in srgb, var(--green-700) 32%, transparent);
}

.fs-risk-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.65rem;
  border-radius: var(--r-md);
  background: var(--lv-bg);
  color: var(--lv);
  border: 1px solid var(--lv-line);
  font-size: var(--fs-2);
  font-weight: 500;
  white-space: nowrap;
}

.fs-risk-banner {
  position: relative;
  display: block;
  overflow: hidden;
  border-radius: var(--r-xl);
  background:
    radial-gradient(
      70% 130% at 0 0,
      color-mix(in srgb, var(--lv) 17%, transparent),
      transparent 70%
    ),
    linear-gradient(var(--lv-bg), var(--lv-bg)), var(--surface);
  border: 1px solid var(--lv-line);
  color: var(--ink);
}

.fs-risk-main {
  display: flex;
  align-items: center;
  gap: clamp(1rem, 2.4vw, 1.75rem);
  padding: clamp(1.1rem, 2.4vw, 1.6rem);
}

.fs-risk-copy {
  flex: 1;
  min-width: 0;
}

.fs-risk-level {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font: 400 2rem / 1.1 var(--f-display);
  letter-spacing: -0.03em;
  color: var(--lv);
}

.fs-risk-edge {
  position: absolute !important;
  inset: auto 0 0 !important;
  top: auto !important;
  transform: none !important;
}

.fs-risk-ring {
  position: relative;
  width: 7rem;
  height: 7rem;
  flex: none;
}

@media (max-width: 600px) {
  .fs-risk-main {
    align-items: flex-start;
  }

  .fs-risk-ring {
    width: 4.6rem;
    height: 4.6rem;
  }

  .fs-risk-score-num {
    font-size: 1.4rem !important;
  }

  .fs-risk-level {
    font-size: 1.4rem;
    white-space: nowrap;
  }

  .fs-risk-level .v-icon {
    display: none;
  }
}

.fs-risk-ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.fs-risk-ring circle {
  fill: none;
  stroke-width: 6;
}

.fs-risk-ring-track {
  stroke: color-mix(in srgb, var(--lv) 18%, transparent);
}

.fs-risk-ring-val {
  stroke: var(--lv);
  stroke-linecap: round;
  stroke-dasharray: 264;
  transition: stroke-dashoffset var(--t-slow) var(--ease);
}

.fs-risk-ring-label {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
  color: var(--lv);
}

.fs-risk-score-num {
  font-family: var(--f-display);
  font-size: 1.9rem;
  font-weight: 400;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.fs-risk-ring-label small {
  font-family: var(--f-mono);
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  opacity: 0.85;
  margin-top: 2px;
}

.fs-risk-sentence {
  margin: 0.4rem 0 0;
  color: var(--ink-2);
  font-size: var(--fs-5);
  line-height: 1.45;
}

@media (prefers-reduced-motion: no-preference) {
  .fs-risk-banner {
    animation: fs-banner-in 0.6s var(--ease) backwards;
  }

  .fs-risk-ring-val {
    animation: fs-ring-draw 1.1s var(--ease) backwards;
  }

  .fs-risk-edge {
    animation: fs-edge-draw 1.1s var(--ease) backwards;
  }

  .fs-risk-level .v-icon {
    animation: fs-stamp 0.55s var(--ease) 0.35s backwards;
  }

  .fs-risk-level,
  .fs-risk-sentence {
    animation: fs-sharpen 0.7s var(--ease) 0.12s backwards;
  }

  .fs-risk-sentence {
    animation-delay: 0.24s;
  }

  .fs-risk--high .fs-risk-ring::after {
    content: '';
    position: absolute;
    inset: 6%;
    border-radius: 50%;
    border: 2px solid var(--lv);
    opacity: 0;
    animation: fs-alarm 1s var(--ease) 0.95s 2;
  }
}

@keyframes fs-banner-in {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.985);
  }
}

@keyframes fs-ring-draw {
  from {
    stroke-dashoffset: 264;
  }
}

@keyframes fs-edge-draw {
  from {
    clip-path: inset(0 100% 0 0);
  }
}

@keyframes fs-stamp {
  from {
    opacity: 0;
    transform: scale(2.2) rotate(-12deg);
  }
}

@keyframes fs-alarm {
  from {
    opacity: 0.8;
  }

  to {
    opacity: 0;
    transform: scale(1.45);
  }
}
</style>
