<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import tr from '@/locales/tr.js'
import { highlightSegments } from './highlight.js'

const RING_LENGTH = 264

const props = defineProps({
  analysis: { type: Object, required: true },
})

const risk = computed(() => tr.riskLevels[props.analysis.riskLevel])
const segments = computed(() => highlightSegments(props.analysis.text, props.analysis.triggers))
const categories = computed(() => [...new Set(props.analysis.triggers.map((t) => t.category))])

// Halka boş başlar, kart ekrana geldikten sonra puana kadar dolar.
const drawn = ref(false)
const ringOffset = computed(() =>
  drawn.value ? RING_LENGTH - (RING_LENGTH * props.analysis.riskScore) / 100 : RING_LENGTH
)
let frame = 0
onMounted(() => {
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      drawn.value = true
    })
  })
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="rs" :class="`rs-${analysis.riskLevel}`">
    <div class="rs-top">
      <div class="rs-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle class="tr" cx="50" cy="50" r="42" />
          <circle class="vl" cx="50" cy="50" r="42" :style="{ strokeDashoffset: ringOffset }" />
        </svg>
        <b
          ><span>{{ analysis.riskScore }}<small>/ 100</small></span></b
        >
      </div>
      <div>
        <span class="rs-lv"
          ><svg class="i" aria-hidden="true">
            <use :href="analysis.riskLevel === 'low' ? '#i-shield' : '#i-alert'" /></svg
          >{{ risk.label }}</span
        >
        <h3>Mesaj Türü: {{ tr.labels[analysis.label] }}</h3>
        <p>{{ risk.sentence }}</p>
      </div>
    </div>
    <div v-if="analysis.familyNotified" class="rs-row rs-fam">
      <svg class="i" aria-hidden="true"><use href="#i-users" /></svg>Ailenize haber verildi. Aile
      koruyucularınıza bildirim gönderildi.
    </div>
    <div class="rs-row">
      <span class="mono rs-lbl">İşaretli metin</span>
      <p class="rs-msg">
        <template v-for="(segment, i) in segments" :key="i"
          ><mark v-if="segment.hit">{{ segment.text }}</mark
          ><template v-else>{{ segment.text }}</template></template
        >
      </p>
    </div>
    <div v-if="categories.length" class="rs-row chips">
      <span v-for="category in categories" :key="category" class="chip"
        ><i></i>{{ tr.categories[category] }}</span
      >
    </div>
    <div v-if="analysis.links.length" class="rs-row">
      <span class="mono rs-lbl">Bağlantılar</span>
      <div v-for="link in analysis.links" :key="link.url" class="rs-link">
        <svg class="i" aria-hidden="true"><use href="#i-link" /></svg><code>{{ link.url }}</code
        ><span class="vd" :class="`vd-${link.verdict}`"
          >{{ tr.verdicts[link.verdict] }} · {{ tr.linkSources[link.source] }}</span
        >
      </div>
    </div>
    <div class="rs-row">
      <span class="mono rs-lbl">Ne yapmalıyım?</span>
      <ul class="rs-todo">
        <li v-for="item in analysis.recommendations" :key="item">
          <svg class="i" aria-hidden="true"><use href="#i-check" /></svg><span>{{ item }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>
