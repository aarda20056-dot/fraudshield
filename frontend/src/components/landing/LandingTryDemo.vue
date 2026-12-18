<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import tr from '@/locales/tr.js'
import LandingResultCard from './LandingResultCard.vue'
import { TRY_SAMPLES } from './landingSamples.js'
import { prefersReducedMotion } from './motion/env.js'

const STEP_KEYS = Object.keys(tr.steps)
const CHANNEL_ICON = { sms: 'msg', whatsapp: 'msg', email: 'mail' }
const STEP_MS = 430
const RESULT_MS = 350

const box = ref(null)
const tabRefs = ref([])
const activeIndex = ref(0)
const busy = ref(false)
const showResult = ref(false)
// Adım başına durum: '' (bekliyor) | 'run' | 'done' | 'skip'
const stepStates = ref(STEP_KEYS.map(() => ''))

const sample = computed(() => TRY_SAMPLES[activeIndex.value])

let alive = true
let observer = null
// Azaltılmış harekette beklemeler atlanır, sonuç hemen görünür.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, prefersReducedMotion() ? 0 : ms))

function reset() {
  showResult.value = false
  stepStates.value = STEP_KEYS.map(() => '')
}

function select(index) {
  activeIndex.value = index
  reset()
}

async function run() {
  if (busy.value) return
  busy.value = true
  const current = sample.value
  reset()
  for (let k = 0; k < STEP_KEYS.length; k++) {
    if (!(STEP_KEYS[k] in current.steps)) {
      stepStates.value[k] = 'skip'
      continue
    }
    stepStates.value[k] = 'run'
    await wait(STEP_MS)
    if (!alive) return
    stepStates.value[k] = 'done'
  }
  await wait(RESULT_MS)
  if (!alive) return
  showResult.value = true
  busy.value = false
}

function stepNote(index) {
  const state = stepStates.value[index]
  if (state === 'skip') return 'gerekmedi'
  if (state === 'done') return `${sample.value.steps[STEP_KEYS[index]]} ms`
  return ''
}

function pick(index) {
  if (busy.value) return
  select(index)
  void run()
}

// Sekme listesinde ok tuşları, Home ve End odağı taşır; seçim Enter ya da boşlukla yapılır.
function onTabKeydown(event) {
  const tabs = tabRefs.value
  const at = tabs.indexOf(document.activeElement)
  if (at < 0) return
  const next = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: tabs.length - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  tabs[(next + tabs.length) % tabs.length].focus()
}

onMounted(() => {
  // Modül ekrana girince ilk örnek kendiliğinden çalışır.
  if (!('IntersectionObserver' in window) || !box.value) return
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries[0].isIntersecting) return
      observer.disconnect()
      void run()
    },
    { threshold: 0.4 }
  )
  observer.observe(box.value)
})

onBeforeUnmount(() => {
  alive = false
  observer?.disconnect()
})
</script>

<template>
  <section id="dene" class="sec">
    <div class="wrap">
      <span class="mono eyebrow rv">Deneyin</span>
      <h2 class="h2 rv">Bir mesaj seçin, <em>sonucu görün.</em></h2>
      <p class="lead rv">
        Aşağıdaki dört mesaj panelin demo verisinden alındı. Kendi mesajınızı kontrol etmek için
        giriş yapmanız yeterli.
      </p>

      <div ref="box" class="try rv">
        <div class="try-l">
          <div class="tabs" role="tablist" aria-label="Örnek mesajlar" @keydown="onTabKeydown">
            <button
              v-for="(item, i) in TRY_SAMPLES"
              :id="`tryTab${i}`"
              :key="item.key"
              ref="tabRefs"
              class="tab"
              type="button"
              role="tab"
              aria-controls="tryPanel"
              :aria-selected="i === activeIndex"
              :tabindex="i === activeIndex ? 0 : -1"
              @click="pick(i)"
            >
              <svg class="i" aria-hidden="true">
                <use :href="`#i-${CHANNEL_ICON[item.channel]}`" /></svg
              ><span
                >{{ item.title }}<small>{{ tr.channels[item.channel] }}</small></span
              >
            </button>
          </div>
          <div class="try-from mono">
            <span>{{ tr.channels[sample.channel] }} · {{ sample.sender }}</span
            ><span class="sample-tag">Örnek mesaj</span>
          </div>
          <p class="try-msg">{{ sample.text }}</p>
          <button class="btn btn-main" type="button" @click="run">
            <svg class="i" aria-hidden="true"><use href="#i-scan" /></svg>Kontrol Et
          </button>
        </div>
        <div
          id="tryPanel"
          class="try-r"
          role="tabpanel"
          aria-live="polite"
          :aria-labelledby="`tryTab${activeIndex}`"
        >
          <ul class="pipe" :hidden="showResult">
            <li
              v-for="(key, k) in STEP_KEYS"
              :key="key"
              :class="{ run: stepStates[k] === 'run', done: stepStates[k] === 'done' }"
            >
              <i>{{ stepStates[k] === 'done' ? '✓' : k + 1 }}</i>{{ tr.steps[key]
              }}<span>{{ stepNote(k) }}</span>
            </li>
          </ul>
          <div :hidden="!showResult">
            <LandingResultCard v-if="showResult" :key="sample.key" :analysis="sample" />
          </div>
          <div class="try-foot" :hidden="!showResult">
            <span class="mono sample-tag">Örnek sonuç · demo verisi</span>
            <RouterLink class="btn btn-ghost" to="/login"
              >Kendi mesajınızı kontrol edin
              <svg class="i arw" aria-hidden="true"><use href="#i-arrow" /></svg
            ></RouterLink>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
