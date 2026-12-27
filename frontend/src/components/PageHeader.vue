<script setup>
defineProps({
  title: { type: String, required: true },
  /** Başlığın soluk devamı; tanıtım sayfasındaki iki tonlu başlıklar gibi. */
  tail: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  backTo: { type: [String, Object], default: null },
  backLabel: { type: String, default: 'Geri dön' },
})
</script>

<template>
  <header class="fs-page-header">
    <div>
      <v-btn
        v-if="backTo"
        :to="backTo"
        variant="text"
        rounded="sm"
        prepend-icon="mdi-arrow-left"
        class="mb-3 ml-n2 px-2 fs-back-btn"
      >
        {{ backLabel }}
      </v-btn>
      <h1 class="fs-page-title">
        {{ title
        }}<template v-if="tail"
          >, <em>{{ tail }}</em></template
        >
      </h1>
      <p v-if="subtitle" class="fs-page-subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="d-flex flex-wrap align-center ga-2">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.fs-page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem 2rem;
  margin-bottom: 2rem;
}

.fs-page-title {
  font-size: 2.3rem;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: var(--ink);
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.fs-page-title em {
  font-style: normal;
  color: var(--ink-4);
}

.fs-page-subtitle {
  margin: 0.75rem 0 0;
  color: var(--ink-3);
  font-size: var(--fs-5);
  line-height: 1.55;
  max-width: 62ch;
}

.fs-back-btn {
  color: var(--ink-2) !important;
}

.fs-back-btn:hover {
  color: var(--navy) !important;
  background: var(--navy-soft) !important;
}

@media (max-width: 600px) {
  .fs-page-header {
    margin-bottom: 1.5rem;
  }

  .fs-page-title {
    font-size: 1.85rem;
  }
}

/* alçak ekran (dizüstü): sayfa kaydırmadan sığsın */
@media (min-width: 961px) and (max-height: 860px) {
  .fs-page-header {
    margin-bottom: 1.35rem;
  }

  .fs-page-title {
    font-size: 2rem;
  }

  .fs-page-subtitle {
    margin-top: 0.4rem;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .fs-page-title,
  .fs-page-title em,
  .fs-page-subtitle {
    animation: fs-sharpen 0.7s var(--ease) backwards;
  }

  .fs-page-title em {
    display: inline-block;
    animation-delay: 0.14s;
  }

  .fs-page-subtitle {
    animation-delay: 0.2s;
  }
}
</style>
