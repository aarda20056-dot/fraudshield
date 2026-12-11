<script setup>
import { computed } from 'vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  text: { type: String, required: true },
  triggers: { type: Array, default: () => [] },
})

function buildLowerIndexMap(source) {
  let lower = ''
  const map = []
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    const low = ch.toLocaleLowerCase('tr-TR')
    for (let j = 0; j < low.length; j++) {
      map.push(i)
    }
    lower += low
  }
  map.push(source.length)
  return { lower, map }
}

const segments = computed(() => {
  const source = props.text || ''
  if (!source) return []
  const validTriggers = (props.triggers || []).filter((t) => t?.term && t.term.trim())
  if (validTriggers.length === 0) {
    return [{ text: source, highlighted: false, categories: [] }]
  }

  const { lower, map } = buildLowerIndexMap(source)
  const ranges = []

  for (const trigger of validTriggers) {
    const needle = trigger.term.toLocaleLowerCase('tr-TR')
    if (!needle) continue
    let from = 0
    while (from < lower.length) {
      const idx = lower.indexOf(needle, from)
      if (idx === -1) break
      const origStart = map[idx]
      const origEnd = map[idx + needle.length] ?? source.length
      if (origEnd > origStart) {
        ranges.push({
          start: origStart,
          end: origEnd,
          category: trigger.category,
        })
      }
      from = idx + needle.length
    }
  }

  if (ranges.length === 0) {
    return [{ text: source, highlighted: false, categories: [] }]
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end)

  const merged = []
  for (const r of ranges) {
    const prev = merged[merged.length - 1]
    if (!prev || r.start > prev.end) {
      merged.push({
        start: r.start,
        end: r.end,
        categories: r.category ? [r.category] : [],
      })
    } else {
      prev.end = Math.max(prev.end, r.end)
      if (r.category && !prev.categories.includes(r.category)) {
        prev.categories.push(r.category)
      }
    }
  }

  const out = []
  let cursor = 0
  for (const m of merged) {
    if (m.start > cursor) {
      out.push({
        text: source.slice(cursor, m.start),
        highlighted: false,
        categories: [],
      })
    }
    out.push({
      text: source.slice(m.start, m.end),
      highlighted: true,
      categories: m.categories,
    })
    cursor = m.end
  }
  if (cursor < source.length) {
    out.push({
      text: source.slice(cursor),
      highlighted: false,
      categories: [],
    })
  }
  return out
})

function categoryLabel(slug) {
  return tr.categories[slug] || slug
}
</script>

<template>
  <div class="pa-4 rounded-lg border bg-background">
    <div class="text-body-2 font-weight-bold text-secondary mb-2">
      İncelenen Mesaj Metni (Şüpheli ifadeler vurgulanmıştır)
    </div>
    <p class="text-body-1 mb-0" style="white-space: pre-wrap; word-break: break-word">
      <template v-for="(seg, idx) in segments" :key="idx">
        <mark
          v-if="seg.highlighted"
          class="px-1 rounded font-weight-bold"
          style="background-color: #fef08a; color: #713f12"
        >
          {{ seg.text }}
          <span
            v-if="seg.categories.length"
            class="ml-1 font-weight-medium"
            style="font-size: 0.82rem; color: #9a3412"
          >
            ({{ seg.categories.map(categoryLabel).join(', ') }})
          </span>
        </mark>
        <span v-else>{{ seg.text }}</span>
      </template>
    </p>
  </div>
</template>
