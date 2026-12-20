<script setup>
defineProps({
  modelValue: { type: Boolean, required: true },
  title: { type: String, required: true },
  confirmText: { type: String, default: 'Onayla' },
  cancelText: { type: String, default: 'Vazgeç' },
  secondaryText: { type: String, default: '' },
  confirmColor: { type: String, default: 'primary' },
  confirmDisabled: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'confirm', 'cancel', 'secondary'])

function dismiss() {
  emit('update:modelValue', false)
}

function close() {
  dismiss()
  emit('cancel')
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="560"
    @update:model-value="emit('update:modelValue', $event)"
    @keydown.esc="dismiss"
  >
    <v-card class="fs-dialog-card">
      <v-card-title class="fs-dialog-title px-5 py-4">{{ title }}</v-card-title>
      <v-card-text class="text-body-1 px-5 py-4" style="color: var(--ink-2)">
        <slot />
      </v-card-text>
      <v-card-actions class="fs-dialog-actions d-flex flex-wrap justify-end ga-2 px-5 py-4">
        <v-btn
          v-if="secondaryText"
          variant="outlined"
          rounded="sm"
          :disabled="loading"
          @click="emit('secondary')"
        >
          {{ secondaryText }}
        </v-btn>
        <v-btn v-else variant="outlined" rounded="sm" :disabled="loading" @click="close">
          {{ cancelText }}
        </v-btn>
        <v-btn
          :color="confirmColor"
          variant="flat"
          rounded="sm"
          :loading="loading"
          :disabled="confirmDisabled"
          @click="$emit('confirm')"
        >
          {{ confirmText }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.fs-dialog-card {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--ring-2), var(--e3);
  border-radius: var(--r-2xl);
}

.fs-dialog-title {
  font-family: var(--f-display);
  font-size: var(--fs-8);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--ink);
  border-bottom: 1px solid var(--rule);
}

.fs-dialog-actions {
  border-top: 1px solid var(--rule);
}
</style>
