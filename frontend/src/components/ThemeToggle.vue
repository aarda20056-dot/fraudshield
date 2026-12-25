<script setup>
import { useAppTheme } from '@/composables/useAppTheme.js'

const { isLight, toggleTheme } = useAppTheme()
</script>

<template>
  <button
    type="button"
    class="fs-icon-btn tap-target"
    :aria-label="isLight ? 'Koyu temaya geç' : 'Açık temaya geç'"
    :title="isLight ? 'Koyu temaya geç' : 'Açık temaya geç'"
    data-testid="theme-toggle"
    @click="toggleTheme"
  >
    <svg v-if="!isLight" class="fs-icon-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path
        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
      />
    </svg>
    <svg v-else class="fs-icon-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  </button>
</template>

<style scoped>
.fs-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  flex: none;
  border: 0;
  border-radius: var(--r-md);
  background: transparent;
  color: var(--ink);
  box-shadow: var(--ring);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease-ui),
    box-shadow var(--t-fast) var(--ease-ui);
}

.fs-icon-btn:hover {
  background: var(--navy-soft);
  box-shadow: var(--ring-3);
}

.fs-icon-svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
