<script setup>
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  backTo: { type: [String, Object], default: null },
  backLabel: { type: String, default: 'Geri dön' },
})
</script>

<template>
  <header class="fs-page-header d-flex flex-wrap align-end justify-space-between ga-3 mb-6">
    <div>
      <v-btn
        v-if="backTo"
        :to="backTo"
        variant="text"
        rounded="sm"
        prepend-icon="mdi-arrow-left"
        class="mb-2 px-2 fs-back-btn"
      >
        {{ backLabel }}
      </v-btn>
      <h1 class="fs-page-title">{{ title }}</h1>
      <p v-if="subtitle" class="fs-page-subtitle mt-1 mb-0">
        {{ subtitle }}
      </p>
    </div>
    <div v-if="$slots.actions" class="d-flex align-center ga-2">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.fs-page-header {
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--rule);
}

.fs-page-title {
  font-family: var(--f-display);
  font-size: clamp(1.45rem, 2.2vw, 1.85rem);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--ink);
}

.fs-page-subtitle {
  color: var(--ink-3);
  font-size: var(--fs-4);
  line-height: 1.5;
  max-width: 68ch;
}

.fs-back-btn {
  color: var(--ink-2) !important;
}

.fs-back-btn:hover {
  color: var(--navy) !important;
  background: var(--navy-soft) !important;
}
</style>
