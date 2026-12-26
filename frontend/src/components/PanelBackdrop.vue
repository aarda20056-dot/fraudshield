<!-- Tanıtım sayfasının ışık halkaları: sayfa başlığının arkasında, yalnız süs.
     Mesaj kontrol edilirken hızlanır, sonuç gelince risk rengini alır. -->
<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  /** Halkaları sağ kenara alır; sola yaslı sayfa başlıklarının üstünden çizgi geçmez. */
  side: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  /** low | medium | high; boşsa nane */
  level: { type: String, default: '' },
})

const LAYERS = [
  [
    { r: 300, dash: '210 1675', turn: 214, o: 0.55 },
    { r: 326, dash: '140 1908', turn: 262, o: 0.75 },
    { r: 366, dash: '260 2040', turn: 60, o: 0.4 },
  ],
  [
    { r: 312, dash: '420 1540', turn: 196, o: 0.32 },
    { r: 344, dash: '560 1601', turn: 20, o: 0.24 },
    { r: 392, dash: '760 1703', turn: 208, o: 0.16 },
  ],
]

const layers = ref([])

watch(
  () => props.busy,
  (busy) => {
    for (const svg of layers.value) {
      for (const spin of svg.getAnimations?.() ?? []) spin.updatePlaybackRate(busy ? 16 : 1)
    }
  }
)
</script>

<template>
  <div class="fs-backdrop" :class="level && `fs-lit fs-lit--${level}`" aria-hidden="true">
    <div class="fs-rings" :class="{ side }">
      <svg v-for="(rings, index) in LAYERS" :key="index" ref="layers" viewBox="0 0 800 800">
        <circle
          v-for="ring in rings"
          :key="ring.r"
          cx="400"
          cy="400"
          :r="ring.r"
          :stroke-dasharray="ring.dash"
          :stroke-opacity="ring.o"
          :transform="`rotate(${ring.turn} 400 400)`"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
/* kayıtlı renk: bir riskten diğerine geçerken renk yumuşakça değişir */
@property --lit {
  syntax: '<color>';
  inherits: true;
  initial-value: #c2eae0;
}

.fs-backdrop {
  --lit: var(--navy);
  --lit-side: 52%;
  --lit-top: 14%;
  position: absolute;
  inset: 0 0 auto;
  height: min(46rem, 100dvh - 68px);
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  transition: --lit 0.9s var(--ease);
  background:
    radial-gradient(38% 46% at 0 34%, var(--glow), transparent 72%),
    radial-gradient(38% 46% at 100% 34%, var(--glow), transparent 72%);
  mask-image: linear-gradient(#000 45%, transparent);
}

.fs-backdrop::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(
      48% 72% at 100% 36%,
      color-mix(in srgb, var(--lit) var(--lit-side), transparent),
      transparent 78%
    ),
    radial-gradient(
      48% 72% at 0 36%,
      color-mix(in srgb, var(--lit) var(--lit-side), transparent),
      transparent 78%
    ),
    linear-gradient(color-mix(in srgb, var(--lit) var(--lit-top), transparent), transparent 70%);
  opacity: 0;
  transition: opacity 0.9s var(--ease);
}

.fs-lit::before {
  opacity: 1;
}

.fs-lit--high {
  --lit: var(--red-700);
}

.fs-lit--medium {
  --lit: var(--amber-700);
}

.fs-lit--low {
  --lit: var(--green-700);
}

.fs-rings {
  position: absolute;
  left: 50%;
  top: 0;
  width: max(84rem, 118vw);
  aspect-ratio: 1;
  transform: translate(-50%, -13%);
  opacity: 0.55;
}

.fs-rings svg {
  position: absolute;
  inset: 0;
  fill: none;
  stroke: var(--lit);
  stroke-width: 0.8;
}

.fs-rings {
  transition: opacity 0.9s var(--ease);
}

.fs-lit .fs-rings {
  opacity: 1;
}

.fs-lit .fs-rings svg {
  stroke-width: 1.2;
}

.fs-rings.side {
  left: 108%;
  mask-image: linear-gradient(#000 21%, transparent 28%);
}

@media (max-width: 960px) {
  /* dar ekranda yazılar ışığın üstüne gelir; okunurluk için daha hafif */
  .fs-backdrop {
    --lit-side: 30%;
  }

  .fs-rings.side {
    display: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .fs-rings {
    animation: fs-rings-in 1.8s var(--ease) backwards;
  }

  .fs-rings svg {
    animation: fs-orbit 130s linear infinite;
  }

  .fs-rings svg:last-child {
    animation-duration: 190s;
    animation-direction: reverse;
  }
}

@keyframes fs-orbit {
  to {
    transform: rotate(1turn);
  }
}

@keyframes fs-rings-in {
  from {
    opacity: 0;
    transform: translate(-50%, -13%) scale(1.06) rotate(-14deg);
  }
}
</style>
