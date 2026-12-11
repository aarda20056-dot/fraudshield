<script setup>
import tr from '@/locales/tr.js'

defineProps({
  links: { type: Array, default: () => [] },
})

function verdictColor(verdict) {
  if (verdict === 'clean') return 'success'
  if (verdict === 'malicious') return 'error'
  return 'secondary'
}

function verdictIcon(verdict) {
  if (verdict === 'clean') return 'mdi-check-circle-outline'
  if (verdict === 'malicious') return 'mdi-alert-octagon-outline'
  return 'mdi-help-circle-outline'
}
</script>

<template>
  <div v-if="links && links.length > 0" class="pa-4 rounded-lg border">
    <h3 class="text-subtitle-1 font-weight-bold mb-3">
      Mesajdaki Bağlantılar (Güvenlik nedeniyle tıklanamaz)
    </h3>
    <v-list density="comfortable" class="pa-0 bg-transparent">
      <v-list-item v-for="(item, idx) in links" :key="idx" class="px-0 py-2 border-b">
        <div class="d-flex flex-wrap align-center justify-space-between ga-2">
          <code
            class="text-body-2 pa-1 rounded bg-background"
            style="word-break: break-all; user-select: text"
          >
            {{ item.url }}
          </code>
          <v-chip
            :color="verdictColor(item.verdict)"
            :prepend-icon="verdictIcon(item.verdict)"
            variant="flat"
            class="font-weight-bold"
          >
            {{ tr.verdicts[item.verdict] || tr.verdicts.unknown }}
          </v-chip>
        </div>
      </v-list-item>
    </v-list>
  </div>
</template>
