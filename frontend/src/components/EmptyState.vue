<script setup>
defineProps({
  icon: { type: String, default: 'mdi-inbox-outline' },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  actionLabel: { type: String, default: '' },
  actionTo: { type: [String, Object], default: null },
})

defineEmits(['action'])
</script>

<template>
  <v-card class="pa-8 text-center fs-empty-state">
    <div class="fs-empty-icon mx-auto mb-4" aria-hidden="true">
      <v-icon :icon="icon" size="32" />
    </div>
    <h2 class="fs-empty-title mb-2">{{ title }}</h2>
    <p v-if="description" class="fs-empty-desc mx-auto mb-5">
      {{ description }}
    </p>
    <v-btn
      v-if="actionLabel"
      color="primary"
      :to="actionTo || undefined"
      @click="!actionTo && $emit('action')"
    >
      {{ actionLabel }}
    </v-btn>
  </v-card>
</template>

<style scoped>
.fs-empty-state {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--ring);
  border-radius: var(--r-xl);
}

.fs-empty-icon {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: var(--r-lg);
  background: var(--tint);
  color: var(--ink-2);
  box-shadow: var(--ring);
}

.fs-empty-title {
  font-family: var(--f-display);
  font-size: var(--fs-8);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--ink);
}

.fs-empty-desc {
  color: var(--ink-3);
  font-size: var(--fs-4);
  line-height: 1.55;
  max-width: 52ch;
}
</style>
