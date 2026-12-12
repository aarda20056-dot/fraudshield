<script setup>
import { onMounted, ref } from 'vue'
import { useEducationStore } from '@/stores/education.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const educationStore = useEducationStore()
const selectedCategory = ref('')

const categoryFilters = [
  { title: 'Tümü', value: '' },
  ...Object.entries(tr.categories).map(([value, title]) => ({ value, title })),
]

function selectCategory(category) {
  selectedCategory.value = category
  void educationStore.fetchList({ category })
}

onMounted(() => {
  void educationStore.fetchList()
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.education"
      subtitle="Yaygın dolandırıcılık yöntemlerini ve korunma yollarını öğrenin."
    />

    <fieldset class="d-flex flex-wrap ga-2 mb-5 border-0 pa-0">
      <legend class="d-sr-only">Kategori filtresi</legend>
      <v-chip
        v-for="cat in categoryFilters"
        :key="cat.value || 'all'"
        :color="selectedCategory === cat.value ? 'primary' : 'default'"
        :variant="selectedCategory === cat.value ? 'flat' : 'outlined'"
        class="font-weight-medium"
        style="min-height: 40px"
        @click="selectCategory(cat.value)"
      >
        {{ cat.title }}
      </v-chip>
    </fieldset>

    <ErrorBox
      v-if="educationStore.error"
      :message="educationStore.error.message"
      :request-id="educationStore.error.requestId || ''"
      @retry="educationStore.fetchList({ category: selectedCategory })"
    />

    <v-skeleton-loader v-else-if="educationStore.loading" type="card@3" class="mb-4" />

    <EmptyState
      v-else-if="educationStore.items.length === 0"
      icon="mdi-book-open-variant"
      title="Eğitim içeriği bulunamadı"
      description="Seçtiğiniz kategori için henüz yayınlanmış eğitim rehberi bulunmuyor."
    />

    <v-row v-else>
      <v-col v-for="item in educationStore.items" :key="item.slug" cols="12" md="6">
        <v-card
          variant="outlined"
          class="pa-5 h-100 d-flex flex-column justify-space-between"
          data-testid="education-card"
        >
          <div>
            <div class="d-flex flex-wrap align-center ga-2 mb-3">
              <v-chip color="primary" variant="tonal" size="small" class="font-weight-bold">
                {{ tr.categories[item.categorySlug] || item.categorySlug }}
              </v-chip>
            </div>
            <h2 class="text-h6 font-weight-bold mb-2">{{ item.title }}</h2>
            <p class="text-body-1 text-secondary mb-4">{{ item.summary }}</p>
            <div v-if="item.tags?.length" class="d-flex flex-wrap ga-1 mb-4">
              <v-chip v-for="tag in item.tags" :key="tag" size="x-small" variant="outlined">
                #{{ tag }}
              </v-chip>
            </div>
          </div>

          <div>
            <v-btn
              :to="`/education/${item.slug}`"
              color="primary"
              variant="flat"
              class="tap-target"
              append-icon="mdi-arrow-right"
            >
              Rehberi Oku
            </v-btn>
          </div>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>
