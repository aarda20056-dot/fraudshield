<script setup>
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <EmptyState
    icon="mdi-map-marker-question-outline"
    title="Sayfa Bulunamadı (404)"
    description="Aradığınız sayfa taşınmış veya adresi yanlış yazılmış olabilir."
    action-label="Ana Sayfaya Dön"
    action-to="/analyze"
  />
</template>
