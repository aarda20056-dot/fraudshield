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
  <v-expansion-panels variant="accordion" class="mt-4">
    <v-expansion-panel>
      <v-expansion-panel-title class="font-weight-bold">
        <v-icon icon="mdi-code-tags" class="mr-2" aria-hidden="true" />
        Teknik ayrıntı
      </v-expansion-panel-title>

      <v-expansion-panel-text>
        <template v-if="mode === 'analysis' && analysis">
          <div class="d-flex flex-wrap ga-4 mb-4 text-body-2" style="font-size: 0.89rem">
            <div>
              <strong>Analiz Kimliği:</strong> <code>{{ analysis.id }}</code>
            </div>
            <div>
              <strong>Model Sürümü:</strong> <code>{{ analysis.modelVersion || '—' }}</code>
            </div>
            <div><strong>Zaman:</strong> {{ formatDate(analysis.createdAt) }}</div>
            <div><strong>Toplam Süre:</strong> {{ totalDurationMs }} ms</div>
          </div>

          <h4 class="text-subtitle-2 font-weight-bold mb-2">İşlem Adımları (steps)</h4>
          <v-table density="compact" class="mb-4 border rounded">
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
                  <code>{{ step.name }}</code>
                </td>
                <td class="text-right">{{ step.durationMs }} ms</td>
              </tr>
            </tbody>
          </v-table>

          <div v-if="analysis.links && analysis.links.length">
            <h4 class="text-subtitle-2 font-weight-bold mb-2">Bağlantı Kaynakları</h4>
            <ul class="pl-5 text-body-2" style="font-size: 0.89rem">
              <li v-for="(lnk, i) in analysis.links" :key="i" class="mb-1">
                <code>{{ lnk.url }}</code> → <strong>{{ linkSourceLabel(lnk.source) }}</strong>
                <span v-if="lnk.source">
                  (<code>{{ lnk.source }}</code
                  >)</span
                >
              </li>
            </ul>
          </div>
        </template>

        <template v-else-if="mode === 'complaint' && complaint">
          <div class="d-flex flex-wrap ga-4 mb-4 text-body-2" style="font-size: 0.89rem">
            <div>
              <strong>İhbar Numarası (complaintNo):</strong>
              <code>{{ complaint.complaintNo || '—' }}</code>
            </div>
            <div>
              <strong>Kategori:</strong> <code>{{ complaint.category }}</code>
            </div>
            <div><strong>Oluşturulma:</strong> {{ formatDate(complaint.createdAt) }}</div>
          </div>

          <div v-if="complaint.statusHistory?.length" class="mb-4">
            <h4 class="text-subtitle-2 font-weight-bold mb-2">
              Durum Geçmişi Zaman Damgaları (statusHistory)
            </h4>
            <v-table density="compact" class="border rounded">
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
                    <code>{{ tr.complaintStatuses[entry.status] || entry.status }}</code>
                  </td>
                  <td>{{ formatDate(entry.at) }}</td>
                  <td>
                    <code>{{ entry.at }}</code>
                  </td>
                  <td>{{ entry.note || '—' }}</td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <div class="mb-4">
            <div class="d-flex align-center justify-space-between mb-1">
              <h4 class="text-subtitle-2 font-weight-bold">Ham SOAP İstek Zarfı (request)</h4>
              <v-btn
                v-if="complaint.rawSoapEnvelope?.request"
                size="small"
                variant="outlined"
                prepend-icon="mdi-content-copy"
                @click="copyText('req', complaint.rawSoapEnvelope.request)"
              >
                {{ copiedKey === 'req' ? 'Kopyalandı' : tr.buttons.copy }}
              </v-btn>
            </div>
            <pre
              class="pa-3 rounded border bg-background overflow-x-auto"
              style="font-size: 0.82rem; white-space: pre-wrap; overflow-wrap: anywhere"
              >{{ complaint.rawSoapEnvelope?.request || 'İstek zarfı yok' }}</pre>
          </div>

          <div>
            <div class="d-flex align-center justify-space-between mb-1">
              <h4 class="text-subtitle-2 font-weight-bold">Ham SOAP Yanıt Zarfı (response)</h4>
              <v-btn
                v-if="complaint.rawSoapEnvelope?.response"
                size="small"
                variant="outlined"
                prepend-icon="mdi-content-copy"
                @click="copyText('res', complaint.rawSoapEnvelope.response)"
              >
                {{ copiedKey === 'res' ? 'Kopyalandı' : tr.buttons.copy }}
              </v-btn>
            </div>
            <pre
              class="pa-3 rounded border bg-background overflow-x-auto"
              style="font-size: 0.82rem; white-space: pre-wrap; overflow-wrap: anywhere"
              >{{ complaint.rawSoapEnvelope?.response || 'Kurumdan yanıt alınamadı' }}</pre>
          </div>
        </template>
      </v-expansion-panel-text>
    </v-expansion-panel>
  </v-expansion-panels>
</template>
