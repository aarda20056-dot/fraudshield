<script setup>
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  backTo: { type: [String, Object], default: null },
  backLabel: { type: String, default: 'Geri dön' },
})
</script>

<template>
  <header class="d-flex flex-wrap align-center justify-space-between ga-3 mb-6">
    <div>
      <v-btn
        v-if="backTo"
        :to="backTo"
        variant="text"
        prepend-icon="mdi-arrow-left"
        class="mb-2 px-2"
      >
        {{ backLabel }}
      </v-btn>
      <h1 class="text-h5 text-md-h4 font-weight-bold text-on-background">
        {{ title }}
      </h1>
      <p v-if="subtitle" class="text-body-1 text-secondary mt-1 mb-0">
        {{ subtitle }}
      </p>
    </div>
    <div v-if="$slots.actions" class="d-flex align-center ga-2">
      <slot name="actions" />
    </div>
  </header>
</template>
