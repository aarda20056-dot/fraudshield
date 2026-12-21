<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.js'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const fullName = ref('')
const email = ref('')
const password = ref('')
const passwordConfirm = ref('')
const showPassword = ref(false)
const loading = ref(false)
const errorState = ref(null)

async function handleSubmit() {
  errorState.value = null
  const trimmedName = fullName.value.trim()
  const trimmedEmail = email.value.trim()

  if (trimmedName.length < 2) {
    errorState.value = { message: 'Ad soyad en az 2 karakter olmalıdır.', requestId: '' }
    return
  }
  if (!trimmedEmail?.includes('@')) {
    errorState.value = { message: 'Geçerli bir e-posta adresi girin.', requestId: '' }
    return
  }
  if (password.value.length < 8 || password.value.length > 72) {
    errorState.value = { message: 'Şifreniz 8 ile 72 karakter arasında olmalıdır.', requestId: '' }
    return
  }
  if (password.value !== passwordConfirm.value) {
    errorState.value = { message: 'Girdiğiniz şifreler birbiriyle eşleşmiyor.', requestId: '' }
    return
  }

  loading.value = true
  try {
    await authStore.register({
      fullName: trimmedName,
      email: trimmedEmail,
      password: password.value,
    })
    await authStore.login({ email: trimmedEmail, password: password.value })
    const target = typeof route.query.redirect === 'string' ? route.query.redirect : '/analyze'
    await router.push(target.startsWith('/') ? target : '/analyze')
  } catch (err) {
    errorState.value = {
      message: err.code === 'EMAIL_ALREADY_REGISTERED' ? 'Bu e-posta zaten kayıtlı.' : err.message,
      requestId: err.requestId || '',
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="mx-auto py-4 py-md-8" style="max-width: 500px">
    <RouterLink to="/" class="fs-back-link mb-4">
      <v-icon icon="mdi-arrow-left" size="18" aria-hidden="true" />
      <span>Tanıtım sayfasına dön</span>
    </RouterLink>

    <v-card class="fs-surface-card pa-6 pa-md-8">
      <div class="fs-eyebrow mb-2">Kayıt · Yeni Hesap</div>
      <h1 class="fs-section-heading mb-2" style="font-size: 1.6rem">{{ tr.nav.register }}</h1>
      <p class="text-body-1 fs-muted mb-6">
        Ücretsiz hesap oluşturarak mesajlarınızı güvenle kontrol edebilirsiniz.
      </p>

      <ErrorBox
        v-if="errorState"
        :message="errorState.message"
        :request-id="errorState.requestId"
        :show-retry="false"
      />

      <v-form @submit.prevent="handleSubmit">
        <div class="mb-4">
          <label for="reg-fullname" class="d-block font-weight-bold mb-2">Ad Soyad</label>
          <v-text-field
            id="reg-fullname"
            v-model="fullName"
            autocomplete="name"
            placeholder="Örn. Ayşe Demir"
            hide-details="auto"
            required
          />
        </div>

        <div class="mb-4">
          <label for="reg-email" class="d-block font-weight-bold mb-2">E-posta adresi</label>
          <v-text-field
            id="reg-email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="ornek@eposta.com"
            hide-details="auto"
            required
          />
        </div>

        <div class="mb-4">
          <label for="reg-password" class="d-block font-weight-bold mb-2">
            Şifre (en az 8 karakter)
          </label>
          <v-text-field
            id="reg-password"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            hide-details="auto"
            required
          >
            <template #append-inner>
              <v-btn
                variant="text"
                size="small"
                :aria-label="showPassword ? tr.buttons.hidePassword : tr.buttons.showPassword"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? tr.buttons.hidePassword : tr.buttons.showPassword }}
              </v-btn>
            </template>
          </v-text-field>
        </div>

        <div class="mb-6">
          <label for="reg-password-confirm" class="d-block font-weight-bold mb-2">
            Şifre tekrarı
          </label>
          <v-text-field
            id="reg-password-confirm"
            v-model="passwordConfirm"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            hide-details="auto"
            required
          />
        </div>

        <v-btn
          type="submit"
          color="primary"
          block
          size="large"
          :loading="loading"
          :disabled="loading"
        >
          {{ tr.nav.register }}
        </v-btn>
      </v-form>

      <div class="mt-6 text-center text-body-1 fs-muted">
        Zaten hesabınız var mı?
        <router-link
          :to="{ path: '/login', query: route.query }"
          class="font-weight-bold text-primary"
        >
          {{ tr.nav.login }}
        </router-link>
      </div>
    </v-card>
  </div>
</template>
