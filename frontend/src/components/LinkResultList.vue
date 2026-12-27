<script setup>
import tr from '@/locales/tr.js'

defineProps({
  links: { type: Array, default: () => [] },
})

function verdictColor(verdict) {
  if (verdict === 'malicious') return 'error'
  return 'secondary'
}

function verdictIcon(verdict) {
  if (verdict === 'clean') return 'mdi-information-outline'
  if (verdict === 'malicious') return 'mdi-alert-octagon-outline'
  return 'mdi-help-circle-outline'
}
</script>

<template>
  <div v-if="links && links.length > 0" class="fs-links-box">
    <h3 class="fs-part-title">
      Bağlantılar <span class="fs-muted">güvenliğiniz için tıklanamaz</span>
    </h3>
    <v-list density="comfortable" class="fs-rows pa-0">
      <v-list-item v-for="(item, idx) in links" :key="idx" class="px-4 py-3">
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
            :color="verdictColor(item.verdict)"
            :prepend-icon="verdictIcon(item.verdict)"
            variant="tonal"
            rounded="sm"
            size="small"
            class="font-weight-medium fs-verdict"
          >
            {{ tr.verdicts[item.verdict] || tr.verdicts.unknown }}
            <template v-if="item.source && tr.linkSources[item.source]">
              · {{ tr.linkSources[item.source] }}
            </template>
          </v-chip>
        </div>
      </v-list-item>
    </v-list>
    <p
      v-if="links.some((link) => link.verdict === 'clean')"
      class="fs-link-note mt-3 mb-0"
      data-testid="link-clean-note"
    >
      {{ tr.linkCleanNote }}
    </p>
  </div>
</template>

<style scoped>
.fs-verdict {
  height: auto;
  min-height: 1.6rem;
  white-space: normal;
}

.fs-link-note {
  color: var(--ink-3);
  font-size: var(--fs-3);
}

.fs-link-url {
  font-family: var(--f-mono);
  font-size: var(--fs-2);
  color: var(--ink);
  word-break: break-all;
  user-select: text;
}
</style>
