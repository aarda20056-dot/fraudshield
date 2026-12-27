<script setup>
import { computed } from 'vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  text: { type: String, required: true },
  triggers: { type: Array, default: () => [] },
  /** Yalnız mesaj balonu: başlık ve tür etiketi yazılmaz. */
  plain: { type: Boolean, default: false },
})

function buildLowerIndexMap(source) {
  let lower = ''
  const map = []
  let i = 0
  for (const ch of source) {
    const low = ch.toLocaleLowerCase('tr-TR')
    for (let j = 0; j < low.length; j++) {
      map.push(i)
    }
    lower += low
    i += ch.length
  }
  map.push(source.length)
  return { lower, map }
}

function findTriggerRanges(source, lower, map, trigger) {
  const needle = trigger.term.toLocaleLowerCase('tr-TR')
  if (!needle) return []

  const ranges = []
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
  return ranges
}

function mergeOverlappingRanges(ranges) {
  const sorted = ranges.toSorted((a, b) => a.start - b.start || a.end - b.end)
  const merged = []
  for (const r of sorted) {
    const prev = merged.at(-1)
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
  return merged
}

function buildHighlightedSegments(source, merged) {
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
}

const segments = computed(() => {
  const source = props.text || ''
  if (!source) return []

  const validTriggers = (props.triggers || []).filter((t) => t?.term?.trim())
  if (validTriggers.length === 0) {
    return [{ text: source, highlighted: false, categories: [] }]
  }

  const { lower, map } = buildLowerIndexMap(source)
  const ranges = validTriggers.flatMap((trigger) => findTriggerRanges(source, lower, map, trigger))
  if (ranges.length === 0) {
    return [{ text: source, highlighted: false, categories: [] }]
  }

  return buildHighlightedSegments(source, mergeOverlappingRanges(ranges))
})

const hasMarks = computed(() => segments.value.some((segment) => segment.highlighted))

function categoryLabel(slug) {
  return tr.categories[slug] || slug
}
</script>

<template>
  <div>
    <h3 v-if="!plain" class="fs-part-title">
      {{ hasMarks ? 'Takıldığımız yerler' : 'Kontrol edilen mesaj' }}
    </h3>
    <p class="fs-highlight-text fs-highlight-box mb-0">
      <template v-for="(seg, idx) in segments" :key="idx">
        <mark v-if="seg.highlighted" class="fs-mark" :style="{ '--i': idx }">
          {{ seg.text }}
          <span v-if="!plain && seg.categories.length" class="fs-mark-cat">
            ({{ seg.categories.map(categoryLabel).join(', ') }})
          </span>
        </mark>
        <span v-else>{{ seg.text }}</span>
      </template>
    </p>
  </div>
</template>

<style scoped>
.fs-highlight-box {
  background: var(--tint);
  border: 1px solid var(--rule);
  border-radius: var(--r-2xl) var(--r-2xl) var(--r-2xl) var(--r-xs);
  padding: 1rem 1.15rem;
}

.fs-highlight-text {
  color: var(--ink);
  font-size: var(--fs-5);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.fs-mark {
  background: var(--mark);
  color: var(--mark-ink);
  padding: 0.08em 0.32em;
  border-radius: var(--r-xs);
  font-weight: 500;
  box-decoration-break: clone;
}

.fs-mark-cat {
  margin-left: 0.2rem;
  font-size: 0.78em;
  font-weight: 400;
  opacity: 0.9;
}

/* işaretler soldan sağa, fosforlu kalemle çizilir gibi sırayla gelir */
@media (prefers-reduced-motion: no-preference) {
  .fs-mark {
    background: linear-gradient(var(--mark), var(--mark)) no-repeat 0 0 / 100% 100%;
    animation: fs-marker 0.55s var(--ease) backwards;
    animation-delay: calc(0.45s + var(--i) * 0.13s);
  }
}

@keyframes fs-marker {
  from {
    background-size: 0 100%;
    color: var(--ink);
  }
}
</style>
