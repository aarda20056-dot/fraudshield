<template>
  <div class="mx-auto py-8 py-md-12" style="max-width: 560px">
    <v-card class="fs-surface-card pa-6 pa-md-8 text-center">
      <div class="fs-tint-box d-inline-grid pa-3 mb-4" aria-hidden="true">
        <v-icon icon="mdi-shield-lock-outline" size="36" style="color: var(--red-700)" />
      </div>
      <div class="fs-eyebrow mb-2">403 · Yetkisiz Erişim</div>
      <h1 class="fs-section-heading mb-3" style="font-size: 1.5rem">
        Bu Sayfaya Erişim Yetkiniz Yok (403)
      </h1>
      <p class="text-body-1 fs-muted mb-6">
        Bu bölüm yalnızca sistem yöneticileri içindir. Ana ekrana dönerek mesajlarınızı kontrol
        edebilirsiniz.
      </p>
      <div class="d-flex flex-wrap justify-center ga-3">
        <v-btn color="primary" rounded="sm" to="/analyze">Panele dön</v-btn>
        <v-btn variant="outlined" rounded="sm" to="/">Tanıtım sayfasına dön</v-btn>
      </div>
    </v-card>
  </div>
</template>
