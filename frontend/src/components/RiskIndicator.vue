<script setup>
import { computed } from 'vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  riskLevel: { type: String, required: true },
  riskScore: { type: Number, required: true },
  compact: { type: Boolean, default: false },
})

const LEVEL_STYLES = {
  low: {
    color: 'success',
    bg: '#DCFCE7',
    text: '#14532D',
    border: '#15803D',
    badgeBg: '#15803D',
    badgeText: '#FFFFFF',
  },
  medium: {
    color: 'warning',
    bg: '#FEF9C3',
    text: '#713F12',
    border: '#CA8A04',
    badgeBg: '#FACC15',
    badgeText: '#1E293B',
  },
  high: {
    color: 'error',
    bg: '#FEE2E2',
    text: '#7F1D1D',
    border: '#B91C1C',
    badgeBg: '#B91C1C',
    badgeText: '#FFFFFF',
  },
}

const info = computed(() => tr.riskLevels[props.riskLevel] || tr.riskLevels.medium)
const styleCfg = computed(() => LEVEL_STYLES[props.riskLevel] || LEVEL_STYLES.medium)
</script>

<template>
  <span
    v-if="compact"
    class="d-inline-flex align-center ga-1 px-3 py-1 rounded-pill font-weight-bold"
    :style="{
      backgroundColor: styleCfg.badgeBg,
      color: styleCfg.badgeText,
      fontSize: '0.89rem',
    }"
  >
    <v-icon :icon="info.icon" size="18" aria-hidden="true" />
    <span>{{ info.label }} ({{ riskScore }})</span>
  </span>

  <div
    v-else
    role="status"
    aria-live="polite"
    class="pa-4 rounded-lg"
    :style="{
      backgroundColor: styleCfg.bg,
      color: styleCfg.text,
      border: `2px solid ${styleCfg.border}`,
    }"
  >
    <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-3">
      <div class="d-flex align-center ga-3">
        <span
          class="d-inline-flex align-center ga-2 px-3 py-1 rounded-lg font-weight-bold"
          :style="{ backgroundColor: styleCfg.badgeBg, color: styleCfg.badgeText }"
        >
          <v-icon :icon="info.icon" size="22" aria-hidden="true" />
          <span>{{ info.label }}</span>
        </span>
        <span class="text-h6 font-weight-bold">{{ info.sentence }}</span>
      </div>
      <div class="text-h6 font-weight-bold">Risk Puanı: {{ riskScore }} / 100</div>
    </div>

    <v-progress-linear
      :model-value="riskScore"
      :color="styleCfg.color"
      height="12"
      rounded
      :aria-label="`Risk puanı 100 üzerinden ${riskScore}`"
    />
  </div>
</template>
