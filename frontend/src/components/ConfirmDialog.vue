<script setup>
defineProps({
  modelValue: { type: Boolean, required: true },
  title: { type: String, required: true },
  confirmText: { type: String, default: 'Onayla' },
  cancelText: { type: String, default: 'Vazgeç' },
  confirmColor: { type: String, default: 'primary' },
  confirmDisabled: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'confirm', 'cancel'])

function close() {
  emit('update:modelValue', false)
  emit('cancel')
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="560"
    @update:model-value="emit('update:modelValue', $event)"
    @keydown.esc="close"
  >
    <v-card class="pa-2">
      <v-card-title class="text-h6 font-weight-bold">{{ title }}</v-card-title>
      <v-card-text class="text-body-1">
        <slot />
      </v-card-text>
      <v-card-actions class="d-flex flex-wrap justify-end ga-2 pa-4">
        <v-btn variant="outlined" :disabled="loading" @click="close">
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
