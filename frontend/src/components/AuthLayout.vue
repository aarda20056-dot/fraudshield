<script setup>
import AuthShowcase from '@/components/AuthShowcase.vue'
</script>

<template>
  <div class="fs-auth">
    <div class="fs-auth-form">
      <RouterLink to="/" class="fs-back-link mb-6">
        <v-icon icon="mdi-arrow-left" size="18" aria-hidden="true" />
        <span>Tanıtım sayfasına dön</span>
      </RouterLink>
      <slot />
    </div>
    <AuthShowcase class="fs-auth-show" />
  </div>
</template>

<style scoped>
.fs-auth {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1fr);
  border-radius: var(--r-2xl);
  background: var(--tint);
  box-shadow: var(--ring), var(--e3);
  overflow: hidden;
}

.fs-auth-form {
  align-self: center;
  padding: clamp(1.25rem, 4vw, 3rem);
}

.fs-auth-show {
  border-left: 1px solid var(--rule);
  background: color-mix(in srgb, var(--bg) 70%, transparent);
}

@media (max-width: 960px) {
  .fs-auth {
    grid-template-columns: minmax(0, 1fr);
    max-width: 34rem;
    margin-inline: auto;
  }

  .fs-auth-show {
    border-left: 0;
    border-top: 1px solid var(--rule);
  }
}

/* alçak ekran (dizüstü): sayfa kaydırmadan sığsın */
@media (min-width: 961px) and (max-height: 860px) {
  .fs-auth-form {
    padding-block: 0.75rem;
  }

  .fs-auth-form > .fs-back-link {
    margin-bottom: 0.4rem !important;
  }

  .fs-auth-form :deep(h1) {
    margin-bottom: 0.25rem !important;
    font-size: 1.8rem !important;
  }

  .fs-auth-form :deep(label) {
    margin-bottom: 0.1rem !important;
  }

  .fs-auth-form :deep(.v-input) {
    --v-input-control-height: 44px;
  }

  .fs-auth-form > :deep(p) {
    font-size: var(--fs-3);
    line-height: 1.4;
  }

  .fs-auth-form :deep(.mb-6) {
    margin-bottom: 0.7rem !important;
  }

  .fs-auth-form :deep(.mb-4) {
    margin-bottom: 0.45rem !important;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .fs-auth {
    animation: fs-rise 0.8s var(--ease) backwards;
  }

  .fs-auth-form > :deep(*) {
    animation: fs-rise 0.6s var(--ease) 0.15s backwards;
  }
}
</style>
