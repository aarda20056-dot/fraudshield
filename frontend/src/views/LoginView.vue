<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.js'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const errorState = ref(null)

const isMockMode = import.meta.env.VITE_USE_MOCKS === 'true'

function fillDemo(demoEmail) {
  email.value = demoEmail
  if (import.meta.env.VITE_DEMO_PASSCODE) {
    password.value = import.meta.env.VITE_DEMO_PASSCODE
  }
}

async function handleSubmit() {
  errorState.value = null
  if (!email.value.trim() || !password.value) {
    errorState.value = { message: 'Lütfen e-posta ve şifrenizi girin.', requestId: '' }
    return
  }

  loading.value = true
  try {
    await authStore.login({
      email: email.value.trim(),
      password: password.value,
    })
    const target = typeof route.query.redirect === 'string' ? route.query.redirect : '/analyze'
    await router.push(target.startsWith('/') ? target : '/analyze')
  } catch (err) {
    errorState.value = {
      message: err.code === 'INVALID_CREDENTIALS' ? 'E-posta ya da şifre hatalı.' : err.message,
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
      <div class="fs-eyebrow mb-2">Giriş · Dolandırıcılık Kalkanı</div>
      <h1 class="fs-section-heading mb-2" style="font-size: 1.6rem">{{ tr.nav.login }}</h1>
      <p class="text-body-1 fs-muted mb-6">
        Mesajlarınızı kontrol etmek için hesabınıza giriş yapın.
      </p>

      <ErrorBox
        v-if="errorState"
        :message="errorState.message"
        :request-id="errorState.requestId"
        :show-retry="false"
      />

      <v-form @submit.prevent="handleSubmit">
        <div class="mb-4">
          <label for="login-email" class="d-block font-weight-bold mb-2">E-posta adresi</label>
          <v-text-field
            id="login-email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="ornek@eposta.com"
            hide-details="auto"
            required
          />
        </div>

        <div class="mb-6">
          <label for="login-password" class="d-block font-weight-bold mb-2">Şifre</label>
          <v-text-field
            id="login-password"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            hide-details="auto"
            required
          >
            <template #append-inner>
              <v-btn
                variant="text"
                size="small"
                rounded="sm"
                :aria-label="showPassword ? tr.buttons.hidePassword : tr.buttons.showPassword"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? tr.buttons.hidePassword : tr.buttons.showPassword }}
              </v-btn>
            </template>
          </v-text-field>
        </div>

        <v-btn
          type="submit"
          color="primary"
          block
          size="large"
          rounded="sm"
          :loading="loading"
          :disabled="loading"
        >
          {{ tr.nav.login }}
        </v-btn>
      </v-form>

      <div class="mt-6 text-center text-body-1 fs-muted">
        Hesabınız yok mu?
        <router-link
          :to="{ path: '/register', query: route.query }"
          class="font-weight-bold text-primary"
        >
          {{ tr.nav.register }}
        </router-link>
      </div>

      <div v-if="isMockMode" class="fs-tint-box pa-4 mt-6">
        <div class="fs-mono-label mb-1">Sahte API Demo Hesapları (VITE_USE_MOCKS=true)</div>
        <div class="text-body-2 fs-muted mb-3">
          Hesap seçtikten sonra en az 6 karakterli herhangi bir test şifresi girebilirsiniz (hatalı
          şifre testi için: <code class="font-mono">yanlis</code>).
        </div>
        <div class="d-flex flex-wrap ga-2">
          <v-btn
            size="small"
            variant="outlined"
            rounded="sm"
            @click="fillDemo('ayse.demo@example.com')"
          >
            Kullanıcı (Ayşe)
          </v-btn>
          <v-btn
            size="small"
            variant="outlined"
            rounded="sm"
            @click="fillDemo('mehmet.demo@example.com')"
          >
            Koruyucu (Mehmet)
          </v-btn>
          <v-btn
            size="small"
            variant="outlined"
            rounded="sm"
            @click="fillDemo('admin.demo@example.com')"
          >
            Yönetici (Admin)
          </v-btn>
        </div>
      </div>
    </v-card>
  </div>
</template>
