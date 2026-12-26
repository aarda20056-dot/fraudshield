<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useEducationStore } from '@/stores/education.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const educationStore = useEducationStore()

const slug = computed(() => String(route.params.slug || ''))

const bodyBlocks = computed(() => {
  const raw = educationStore.current?.body || ''
  if (!raw.trim()) return []
  return raw
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith('## ')) {
        const [headingLine, ...rest] = block.split('\n')
        return {
          heading: headingLine.replace(/^##\s+/, '').trim(),
          text: rest.join(' ').trim(),
        }
      }
      return { heading: '', text: block }
    })
})

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' }).format(new Date(iso))
}

function loadArticle() {
  if (slug.value) {
    void educationStore.fetchBySlug(slug.value)
  }
}

watch(slug, loadArticle)

onMounted(() => {
  loadArticle()
})
</script>

<template>
  <div>
    <PageHeader
      :title="educationStore.current?.title || tr.nav.education"
      back-to="/education"
      back-label="Eğitim Listesine Dön"
    />

    <v-skeleton-loader v-if="educationStore.detailLoading" type="article" />

    <EmptyState
      v-else-if="educationStore.notFound"
      icon="mdi-book-off-outline"
      title="Eğitim içeriği bulunamadı (404)"
      description="Aradığınız eğitim rehberi kaldırılmış veya bağlantısı hatalı olabilir."
      action-label="Tüm Rehberlere Dön"
      action-to="/education"
      data-testid="education-not-found"
    />

    <ErrorBox
      v-else-if="educationStore.detailError"
      :message="educationStore.detailError.message"
      :request-id="educationStore.detailError.requestId || ''"
      @retry="loadArticle"
    />

    <v-card v-else-if="educationStore.current" class="fs-surface-card pa-6">
      <div class="d-flex flex-wrap align-center ga-3 mb-4">
        <span class="fs-eyebrow">
          {{
            tr.categories[educationStore.current.categorySlug] ||
            educationStore.current.categorySlug
          }}
        </span>
        <span class="font-mono text-body-2 fs-muted">
          • Yayın: {{ formatDate(educationStore.current.publishedAt) }}
        </span>
      </div>

      <p class="text-h6 font-weight-medium mb-5" style="color: var(--ink)">
        {{ educationStore.current.summary }}
      </p>

      <v-divider class="mb-5" style="border-color: var(--rule)" />

      <div class="d-flex flex-column ga-4">
        <div v-for="(block, idx) in bodyBlocks" :key="idx">
          <h2 v-if="block.heading" class="fs-section-heading mb-2">
            {{ block.heading }}
          </h2>
          <p
            v-if="block.text"
            class="text-body-1 mb-0"
            style="white-space: pre-line; color: var(--ink-2)"
          >
            {{ block.text }}
          </p>
        </div>
      </div>

      <div v-if="educationStore.current.tags?.length" class="d-flex flex-wrap ga-2 mt-6">
        <v-chip
          v-for="tag in educationStore.current.tags"
          :key="tag"
          size="small"
          rounded="sm"
          variant="tonal"
          class="font-mono"
        >
          #{{ tag }}
        </v-chip>
      </div>
    </v-card>
  </div>
</template>
