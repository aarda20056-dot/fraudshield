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
  <div role="alert" class="fs-error-box pa-4 mb-4">
    <div class="d-flex align-start ga-3">
      <v-icon
        icon="mdi-alert-circle-outline"
        class="mt-1 flex-shrink-0"
        style="color: var(--red-700)"
        aria-hidden="true"
      />
      <div class="d-flex flex-column ga-2 flex-grow-1">
        <div class="text-body-1 font-weight-bold" style="color: var(--ink)">{{ message }}</div>
        <div v-if="requestId" class="text-body-2" style="color: var(--ink-2)">
          <span class="fs-mono-label mr-2">İstek Kimliği:</span>
          <code class="fs-req-id">{{ requestId }}</code>
        </div>
        <div v-if="showRetry" class="pt-1">
          <v-btn
            color="error"
            variant="outlined"
            rounded="sm"
            prepend-icon="mdi-refresh"
            @click="$emit('retry')"
          >
            {{ retryLabel }}
          </v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fs-error-box {
  background: var(--red-soft);
  border: 1px solid var(--red-line);
  border-left: 3px solid var(--red-700);
  border-radius: var(--r-lg);
  color: var(--ink);
}

.fs-req-id {
  font-family: var(--f-mono);
  font-size: var(--fs-2);
  padding: 0.1rem 0.4rem;
  border-radius: var(--r-xs);
  background: var(--surface);
  border: 1px solid var(--rule);
  color: var(--ink);
}
</style>
