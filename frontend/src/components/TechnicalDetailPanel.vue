<script setup>
import { computed, ref } from 'vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  mode: {
    type: String,
    default: 'analysis',
    validator: (v) => ['analysis', 'complaint'].includes(v),
  },
  analysis: { type: Object, default: null },
  complaint: { type: Object, default: null },
})

const copiedKey = ref('')

const totalDurationMs = computed(() =>
  (props.analysis?.steps || []).reduce((sum, s) => sum + (s.durationMs || 0), 0)
)

function stepLabel(name) {
  return tr.steps[name] || name
}

function linkSourceLabel(source) {
  if (!source) return tr.linkSources.unknown
  return tr.linkSources[source] || source
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(iso))
}

async function copyText(key, value) {
  if (!value || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = ''
    }, 2000)
  } catch {
    // Ignore clipboard rejection
  }
}
</script>

<template>
  <v-expansion-panels variant="accordion" class="mt-4 fs-tech-panels">
    <v-expansion-panel elevation="0" class="fs-tech-panel">
      <v-expansion-panel-title class="font-weight-semibold fs-tech-title">
        <v-icon icon="mdi-code-tags" class="mr-2" aria-hidden="true" />
        Teknik ayrıntı
      </v-expansion-panel-title>

      <v-expansion-panel-text class="pt-3">
        <template v-if="mode === 'analysis' && analysis">
          <div class="d-flex flex-wrap ga-4 mb-4 text-body-2">
            <div>
              <span class="fs-mono-label d-block">Analiz Kimliği</span>
              <code class="font-mono">{{ analysis.id }}</code>
            </div>
            <div>
              <span class="fs-mono-label d-block">Model Sürümü</span>
              <code class="font-mono">{{ analysis.modelVersion || '—' }}</code>
            </div>
            <div>
              <span class="fs-mono-label d-block">Zaman</span>
              <span class="font-mono">{{ formatDate(analysis.createdAt) }}</span>
            </div>
            <div>
              <span class="fs-mono-label d-block">Toplam Süre</span>
              <span class="font-mono" style="font-variant-numeric: tabular-nums">
                {{ totalDurationMs }} ms
              </span>
            </div>
          </div>

          <h4 class="fs-mono-label mb-2">İşlem Adımları (steps)</h4>
          <v-table density="compact" class="mb-4">
            <thead>
              <tr>
                <th scope="col">Adım</th>
                <th scope="col">Ham Ad</th>
                <th scope="col" class="text-right">Süre (ms)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="step in analysis.steps || []" :key="step.name">
                <td>{{ stepLabel(step.name) }}</td>
                <td>
                  <code class="font-mono">{{ step.name }}</code>
                </td>
                <td class="text-right font-mono" style="font-variant-numeric: tabular-nums">
                  {{ step.durationMs }} ms
                </td>
              </tr>
            </tbody>
          </v-table>

          <div v-if="analysis.links && analysis.links.length">
            <h4 class="fs-mono-label mb-2">Bağlantı Kaynakları</h4>
            <ul class="pl-5 text-body-2">
              <li v-for="(lnk, i) in analysis.links" :key="i" class="mb-1">
                <code class="font-mono">{{ lnk.url }}</code> →
                <strong>{{ linkSourceLabel(lnk.source) }}</strong>
                <span v-if="lnk.source">
                  (<code class="font-mono">{{ lnk.source }}</code
                  >)</span
                >
              </li>
            </ul>
          </div>
        </template>

        <template v-else-if="mode === 'complaint' && complaint">
          <div class="d-flex flex-wrap ga-4 mb-4 text-body-2">
            <div>
              <span class="fs-mono-label d-block">İhbar Numarası</span>
              <code class="font-mono">{{ complaint.complaintNo || '—' }}</code>
            </div>
            <div>
              <span class="fs-mono-label d-block">Kategori</span>
              <code class="font-mono">{{ complaint.category }}</code>
            </div>
            <div>
              <span class="fs-mono-label d-block">Oluşturulma</span>
              <span class="font-mono">{{ formatDate(complaint.createdAt) }}</span>
            </div>
          </div>

          <div v-if="complaint.statusHistory?.length" class="mb-4">
            <h4 class="fs-mono-label mb-2">Durum Geçmişi Zaman Damgaları</h4>
            <v-table density="compact">
              <thead>
                <tr>
                  <th scope="col">Durum</th>
                  <th scope="col">Zaman</th>
                  <th scope="col">ISO Zaman Damgası</th>
                  <th scope="col">Not</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(entry, idx) in complaint.statusHistory"
                  :key="`${entry.status}-${entry.at}-${idx}`"
                >
                  <td>
                    <code class="font-mono">
                      {{ tr.complaintStatuses[entry.status] || entry.status }}
                    </code>
                  </td>
                  <td class="font-mono">{{ formatDate(entry.at) }}</td>
                  <td>
                    <code class="font-mono">{{ entry.at }}</code>
                  </td>
                  <td>{{ entry.note || '—' }}</td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <div class="mb-4">
            <div class="d-flex align-center justify-space-between mb-2">
              <h4 class="fs-mono-label mb-0">Ham SOAP İstek Zarfı (request)</h4>
              <v-btn
                v-if="complaint.rawSoapEnvelope?.request"
                size="small"
                variant="outlined"
                rounded="sm"
                prepend-icon="mdi-content-copy"
                @click="copyText('req', complaint.rawSoapEnvelope.request)"
              >
                {{ copiedKey === 'req' ? 'Kopyalandı' : tr.buttons.copy }}
              </v-btn>
            </div>
            <pre class="fs-code-block pa-3">{{
              complaint.rawSoapEnvelope?.request || 'İstek zarfı yok'
            }}</pre>
          </div>

          <div>
            <div class="d-flex align-center justify-space-between mb-2">
              <h4 class="fs-mono-label mb-0">Ham SOAP Yanıt Zarfı (response)</h4>
              <v-btn
                v-if="complaint.rawSoapEnvelope?.response"
                size="small"
                variant="outlined"
                rounded="sm"
                prepend-icon="mdi-content-copy"
                @click="copyText('res', complaint.rawSoapEnvelope.response)"
              >
                {{ copiedKey === 'res' ? 'Kopyalandı' : tr.buttons.copy }}
              </v-btn>
            </div>
            <pre class="fs-code-block pa-3">{{
              complaint.rawSoapEnvelope?.response || 'Kurumdan yanıt alınamadı'
            }}</pre>
          </div>
        </template>
      </v-expansion-panel-text>
    </v-expansion-panel>
  </v-expansion-panels>
</template>

<style scoped>
.fs-tech-panel {
  background: var(--surface) !important;
  color: var(--ink) !important;
  box-shadow: var(--ring) !important;
  border-radius: var(--r-xl) !important;
}

.fs-tech-title {
  color: var(--ink);
  font-family: var(--f-display);
}

.fs-code-block {
  font-family: var(--f-mono);
  font-size: var(--fs-2);
  line-height: 1.55;
  background: var(--tint);
  color: var(--ink);
  border: 1px solid var(--rule);
  border-radius: var(--r-md);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-x: auto;
}
</style>
