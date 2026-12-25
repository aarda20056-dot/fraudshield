<script setup>
import { computed } from 'vue'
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
    <span class="font-mono">({{ riskScore }})</span>
  </span>

  <output
    v-else
    class="fs-risk-banner"
    :class="`fs-risk--${normalizedLevel}`"
    :data-risk-level="normalizedLevel"
  >
    <div class="d-flex flex-wrap align-center ga-4">
      <div class="fs-risk-ring" aria-hidden="true">
        <svg viewBox="0 0 100 100">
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
          <span class="fs-risk-score-num">{{ riskScore }}</span>
          <small>/ 100</small>
        </div>
      </div>

      <div class="flex-grow-1" style="min-width: 220px">
        <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-1">
          <span class="fs-risk-badge">
            <v-icon :icon="info.icon" size="18" aria-hidden="true" />
            <span>{{ info.label }}</span>
          </span>
          <span class="fs-risk-score-text font-mono">Risk Puanı: {{ riskScore }} / 100</span>
        </div>

        <slot name="title" />

        <p class="fs-risk-sentence mb-3">{{ info.sentence }}</p>

        <v-progress-linear
          :model-value="clampedScore"
          :color="progressColor"
          height="6"
          rounded="sm"
          :aria-label="`Risk puanı 100 üzerinden ${riskScore}`"
        />
      </div>
    </div>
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
  font-weight: 700;
  white-space: nowrap;
}

.fs-risk-banner {
  display: block;
  padding: 1.15rem 1.25rem;
  border-radius: var(--r-xl);
  background: var(--lv-bg);
  border: 1px solid var(--lv-line);
  color: var(--ink);
}

.fs-risk-ring {
  position: relative;
  width: 82px;
  height: 82px;
  flex: none;
}

.fs-risk-ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.fs-risk-ring circle {
  fill: none;
  stroke-width: 9;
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
  font-size: var(--fs-10);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.fs-risk-ring-label small {
  font-family: var(--f-mono);
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  opacity: 0.85;
  margin-top: 2px;
}

.fs-risk-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-family: var(--f-mono);
  font-size: var(--fs-2);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--lv);
}

.fs-risk-score-text {
  font-size: var(--fs-2);
  font-weight: 600;
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}

.fs-risk-sentence {
  color: var(--ink-2);
  font-size: var(--fs-4);
  line-height: 1.45;
}
</style>
