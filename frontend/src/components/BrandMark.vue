<script setup>
import ShieldBuddy from './ShieldBuddy.vue'
import tr from '@/locales/tr.js'

defineProps({
  to: { type: [String, Object], default: '/analyze' },
  compactMobile: { type: Boolean, default: true },
  compact: { type: Boolean, default: false },
  mood: { type: String, default: 'idle' },
})
</script>

<template>
  <RouterLink :to="to" class="fs-brand-link" :aria-label="tr.appName">
    <ShieldBuddy face :mood="mood" class="fs-brand-logo" />
    <span v-if="!compact" class="fs-brand-text" :class="{ 'd-none d-sm-inline': compactMobile }">
      {{ tr.appName }}
    </span>
  </RouterLink>
</template>

<style scoped>
.fs-brand-link {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: var(--ink);
  text-decoration: none;
  border-radius: var(--r-sm);
  padding: 0.2rem 0.35rem;
  white-space: nowrap;
  flex-shrink: 0;
}

.fs-brand-logo {
  width: 34px;
  height: 38px;
  flex: none;
}

.fs-brand-text {
  font-family: var(--f-display);
  font-weight: 500;
  font-size: 1rem;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
</style>
