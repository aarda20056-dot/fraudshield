<script setup>
import tr from '@/locales/tr.js'

defineProps({
  to: { type: [String, Object], default: '/analyze' },
  compactMobile: { type: Boolean, default: true },
  compact: { type: Boolean, default: false },
})
</script>

<template>
  <RouterLink :to="to" class="fs-brand-link" :aria-label="tr.appName">
    <svg class="fs-brand-logo" viewBox="0 0 40 40" aria-hidden="true">
      <path
        style="fill: var(--lg-s)"
        d="M20 2.5c4.6 3.4 9.3 4.9 14.5 5.2V20c0 8.8-5.6 14.4-14.5 17.5C11.1 34.4 5.5 28.8 5.5 20V7.7C10.7 7.4 15.4 5.9 20 2.5Z"
      />
      <path
        fill="#FFE45C"
        d="M12.5 14.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-4.3l-4.2 3.6v-3.6h-.5a3 3 0 0 1-3-3z"
      />
      <rect fill="#1E3A5F" x="15.4" y="14.7" width="9.2" height="1.7" rx=".85" />
      <rect fill="#1E3A5F" x="15.4" y="18.3" width="5.6" height="1.7" rx=".85" />
    </svg>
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
  width: 28px;
  height: 28px;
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
