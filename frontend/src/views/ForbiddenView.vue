<script setup>
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <EmptyState
    icon="mdi-shield-lock-outline"
    title="Bu Sayfaya Erişim Yetkiniz Yok (403)"
    description="Bu bölüm yalnızca sistem yöneticileri içindir. Ana ekrana dönerek mesajlarınızı kontrol edebilirsiniz."
    action-label="Mesaj Kontrol'e Dön"
    action-to="/analyze"
  />
</template>
