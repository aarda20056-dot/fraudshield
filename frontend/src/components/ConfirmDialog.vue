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
    <v-card class="pa-2">
      <v-card-title class="text-h6 font-weight-bold">{{ title }}</v-card-title>
      <v-card-text class="text-body-1">
        <slot />
      </v-card-text>
      <v-card-actions class="d-flex flex-wrap justify-end ga-2 pa-4">
        <v-btn
          v-if="secondaryText"
          variant="outlined"
          :disabled="loading"
          @click="emit('secondary')"
        >
          {{ secondaryText }}
        </v-btn>
        <v-btn v-else variant="outlined" :disabled="loading" @click="close">
          {{ cancelText }}
        </v-btn>
        <v-btn
          :color="confirmColor"
          variant="flat"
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
