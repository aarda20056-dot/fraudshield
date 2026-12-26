<script setup>
import tr from '@/locales/tr.js'

defineProps({
  links: { type: Array, default: () => [] },
})

// The lists may not know an address that the address rules warn about.
function shownVerdict({ verdict, warning }) {
  return warning && verdict !== 'malicious' ? 'suspicious' : verdict
}

function verdictColor(verdict) {
  if (verdict === 'suspicious') return 'warning'
  if (verdict === 'malicious') return 'error'
  return 'secondary'
}

function verdictIcon(verdict) {
  if (verdict === 'suspicious') return 'mdi-alert-outline'
  if (verdict === 'clean') return 'mdi-information-outline'
  if (verdict === 'malicious') return 'mdi-alert-octagon-outline'
  return 'mdi-help-circle-outline'
}
</script>

<template>
  <div v-if="links && links.length > 0" class="fs-links-box pa-4">
    <h3 class="fs-mono-label mb-3">Bağlantılar · Güvenlik nedeniyle tıklanamaz</h3>
    <v-list density="comfortable" class="pa-0 bg-transparent">
      <v-list-item
        v-for="(item, idx) in links"
        :key="idx"
        class="px-0 py-2 fs-link-item"
        :class="{ 'fs-link-item--bordered': idx < links.length - 1 }"
      >
        <div class="d-flex flex-wrap align-center justify-space-between ga-2">
          <div class="d-flex align-center ga-2" style="min-width: 0">
            <v-icon
              icon="mdi-link-variant"
              size="18"
              style="color: var(--ink-3)"
              aria-hidden="true"
            />
            <code class="fs-link-url">{{ item.url }}</code>
          </div>
          <v-chip
            :color="verdictColor(shownVerdict(item))"
            :prepend-icon="verdictIcon(shownVerdict(item))"
            variant="tonal"
            rounded="sm"
            size="small"
            class="font-weight-bold font-mono"
          >
            {{ tr.verdicts[shownVerdict(item)] || tr.verdicts.unknown }}
            <template
              v-if="
                shownVerdict(item) !== 'suspicious' && item.source && tr.linkSources[item.source]
              "
            >
              · {{ tr.linkSources[item.source] }}
            </template>
          </v-chip>
        </div>
        <p v-if="item.warning" class="fs-link-warning mt-2 mb-0" data-testid="link-warning">
          {{ item.warning }}
        </p>
      </v-list-item>
    </v-list>
    <p
      v-if="links.some((link) => shownVerdict(link) === 'clean')"
      class="fs-link-note mt-3 mb-0"
      data-testid="link-clean-note"
    >
      {{ tr.linkCleanNote }}
    </p>
  </div>
</template>

<style scoped>
.fs-link-warning {
  color: var(--ink);
  font-size: var(--fs-3);
}

.fs-link-note {
  color: var(--ink-2);
  font-size: var(--fs-2);
}

.fs-links-box {
  background: var(--tint);
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
}

.fs-link-item--bordered {
  border-bottom: 1px solid var(--rule);
}

.fs-link-url {
  font-family: var(--f-mono);
  font-size: var(--fs-2);
  padding: 0.2rem 0.45rem;
  border-radius: var(--r-xs);
  background: var(--surface);
  border: 1px solid var(--rule);
  color: var(--ink);
  word-break: break-all;
  user-select: text;
}
</style>
