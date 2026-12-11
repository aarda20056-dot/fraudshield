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
  <v-card variant="outlined" class="pa-8 text-center">
    <v-icon :icon="icon" size="56" color="secondary" class="mb-3" aria-hidden="true" />
    <h2 class="text-h6 font-weight-bold mb-2">{{ title }}</h2>
    <p v-if="description" class="text-body-1 text-secondary mx-auto mb-5" style="max-width: 52ch">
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
