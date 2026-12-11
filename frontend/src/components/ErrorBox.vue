<script setup>
defineProps({
  message: { type: String, required: true },
  requestId: { type: String, default: '' },
  retryLabel: { type: String, default: 'Tekrar dene' },
  showRetry: { type: Boolean, default: true },
})

defineEmits(['retry'])
</script>

<template>
  <v-alert type="error" variant="tonal" border="start" role="alert" class="mb-4">
    <div class="d-flex flex-column ga-2">
      <div class="text-body-1 font-weight-bold">{{ message }}</div>
      <div v-if="requestId" class="text-body-2" style="font-size: 0.89rem">
        İstek Kimliği: <code>{{ requestId }}</code>
      </div>
      <div v-if="showRetry" class="pt-1">
        <v-btn color="error" variant="outlined" prepend-icon="mdi-refresh" @click="$emit('retry')">
          {{ retryLabel }}
        </v-btn>
      </div>
    </div>
  </v-alert>
</template>
