<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { DEFAULT_THRESHOLDS, useAdminStore } from '@/stores/admin.js'
import PageHeader from '@/components/PageHeader.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const adminStore = useAdminStore()

const mediumInput = ref(DEFAULT_THRESHOLDS['risk.mediumThreshold'])
const highInput = ref(DEFAULT_THRESHOLDS['risk.highThreshold'])
const validationError = ref('')
const savedSuccess = ref(false)

watch(
  () => adminStore.settings,
  (val) => {
    mediumInput.value = val['risk.mediumThreshold']
    highInput.value = val['risk.highThreshold']
  },
  { immediate: true, deep: true }
)

const medNum = computed(() => Number(mediumInput.value))
const highNum = computed(() => Number(highInput.value))

const isPreviewValid = computed(
  () =>
    Number.isInteger(medNum.value) &&
    Number.isInteger(highNum.value) &&
    medNum.value > 0 &&
    medNum.value < highNum.value &&
    highNum.value <= 100
)

const previewBands = computed(() => {
  const med = isPreviewValid.value ? medNum.value : DEFAULT_THRESHOLDS['risk.mediumThreshold']
  const high = isPreviewValid.value ? highNum.value : DEFAULT_THRESHOLDS['risk.highThreshold']
  return {
    lowWidth: `${med}%`,
    medWidth: `${high - med}%`,
    highWidth: `${100 - high}%`,
    lowRange: `0–${med - 1}`,
    medRange: `${med}–${high - 1}`,
    highRange: `${high}–100`,
  }
})

function validateInputs() {
  if (!Number.isInteger(medNum.value) || !Number.isInteger(highNum.value)) {
    return 'Her iki eşik değeri de tam sayı olmalıdır.'
  }
  if (medNum.value <= 0 || medNum.value >= highNum.value || highNum.value > 100) {
    return 'Eşikler 0 < Orta Risk < Yüksek Risk ≤ 100 kuralına uymalıdır.'
  }
  return ''
}

async function handleSave() {
  savedSuccess.value = false
  validationError.value = validateInputs()
  if (validationError.value) return

  try {
    await adminStore.updateSettings({
      'risk.mediumThreshold': medNum.value,
      'risk.highThreshold': highNum.value,
    })
    savedSuccess.value = true
  } catch {
    // Displayed via adminStore.settingsError
  }
}

async function handleResetDefaults() {
  validationError.value = ''
  savedSuccess.value = false
  mediumInput.value = DEFAULT_THRESHOLDS['risk.mediumThreshold']
  highInput.value = DEFAULT_THRESHOLDS['risk.highThreshold']
  try {
    await adminStore.updateSettings({ ...DEFAULT_THRESHOLDS })
    savedSuccess.value = true
  } catch {
    // Displayed via adminStore.settingsError
  }
}

onMounted(() => {
  void adminStore.fetchSettings()
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.adminSettings"
      subtitle="Risk puanı bantlarının alt ve üst sınır eşiklerini yönetin."
    />

    <v-alert type="info" variant="tonal" border="start" class="mb-5">
      {{ tr.disclaimers.thresholdCacheNote }}
    </v-alert>

    <ErrorBox
      v-if="adminStore.settingsError"
      :message="adminStore.settingsError.message"
      :request-id="adminStore.settingsError.requestId || ''"
      @retry="adminStore.fetchSettings()"
    />

    <v-alert
      v-if="savedSuccess"
      type="success"
      variant="tonal"
      closable
      class="mb-4"
      @click:close="savedSuccess = false"
    >
      Sistem risk eşikleri kaydedildi ({{ medNum }} / {{ highNum }}).
    </v-alert>

    <v-alert v-if="validationError" type="error" variant="tonal" class="mb-4" role="alert">
      {{ validationError }}
    </v-alert>

    <v-skeleton-loader v-if="adminStore.settingsLoading" type="article" />

    <v-card v-else variant="outlined" class="pa-5">
      <h2 class="text-h6 font-weight-bold mb-4">Risk Bandı Eşikleri</h2>

      <v-form @submit.prevent="handleSave">
        <v-row class="mb-4">
          <v-col cols="12" sm="6">
            <v-text-field
              v-model.number="mediumInput"
              type="number"
              min="1"
              max="99"
              step="1"
              label="Orta Risk Eşiği (risk.mediumThreshold)"
              hint="Varsayılan: 40"
              persistent-hint
              data-testid="input-medium-threshold"
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field
              v-model.number="highInput"
              type="number"
              min="2"
              max="100"
              step="1"
              label="Yüksek Risk Eşiği (risk.highThreshold)"
              hint="Varsayılan: 70"
              persistent-hint
              data-testid="input-high-threshold"
            />
          </v-col>
        </v-row>

        <div class="mb-6">
          <div class="text-subtitle-2 font-weight-bold mb-2">Önizleme Şeridi (0–100)</div>
          <div
            class="d-flex rounded-lg overflow-hidden border font-weight-bold text-center"
            style="min-height: 44px; font-size: 0.85rem"
            data-testid="threshold-preview-strip"
          >
            <div
              class="d-flex align-center justify-center px-2"
              :style="{
                width: previewBands.lowWidth,
                backgroundColor: '#DCFCE7',
                color: '#14532D',
              }"
            >
              Düşük ({{ previewBands.lowRange }})
            </div>
            <div
              class="d-flex align-center justify-center px-2"
              :style="{
                width: previewBands.medWidth,
                backgroundColor: '#FEF9C3',
                color: '#713F12',
              }"
            >
              Orta ({{ previewBands.medRange }})
            </div>
            <div
              class="d-flex align-center justify-center px-2"
              :style="{
                width: previewBands.highWidth,
                backgroundColor: '#FEE2E2',
                color: '#7F1D1D',
              }"
            >
              Yüksek ({{ previewBands.highRange }})
            </div>
          </div>
        </div>

        <div class="d-flex flex-wrap ga-3">
          <v-btn
            type="submit"
            color="primary"
            class="tap-target"
            prepend-icon="mdi-content-save-outline"
            :loading="adminStore.settingsSaving"
            data-testid="admin-settings-save"
          >
            {{ tr.buttons.save }}
          </v-btn>
          <v-btn
            type="button"
            variant="outlined"
            color="secondary"
            class="tap-target"
            prepend-icon="mdi-restore"
            :loading="adminStore.settingsSaving"
            data-testid="admin-settings-reset"
            @click="handleResetDefaults"
          >
            {{ tr.buttons.resetDefaults }} (40 / 70)
          </v-btn>
        </div>
      </v-form>
    </v-card>
  </div>
</template>
