<!-- Tanıtım sayfasının ışık halkaları: sayfa başlığının arkasında, durağan ve yalnız süs. -->
<script setup>
defineProps({
  /** Halkaları sağ kenara alır; sola yaslı sayfa başlıklarının üstünden çizgi geçmez. */
  side: { type: Boolean, default: false },
})

const RINGS = [
  { r: 300, dash: '210 1675', turn: 214, o: 0.5 },
  { r: 312, dash: '420 1540', turn: 196, o: 0.28 },
  { r: 326, dash: '140 1908', turn: 262, o: 0.7 },
  { r: 344, dash: '560 1601', turn: 226, o: 0.2 },
  { r: 366, dash: '260 2040', turn: 288, o: 0.36 },
  { r: 392, dash: '760 1703', turn: 208, o: 0.13 },
]
</script>

<template>
  <div class="fs-backdrop" aria-hidden="true">
    <svg viewBox="0 0 800 800" :class="{ side }">
      <circle
        v-for="ring in RINGS"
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
</template>

<style scoped>
.fs-backdrop {
  position: absolute;
  inset: 0 0 auto;
  height: 46rem;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  background:
    radial-gradient(38% 46% at 0 34%, var(--glow), transparent 72%),
    radial-gradient(38% 46% at 100% 34%, var(--glow), transparent 72%);
  mask-image: linear-gradient(#000 45%, transparent);
}

.fs-backdrop svg {
  position: absolute;
  left: 50%;
  top: 0;
  width: max(84rem, 118vw);
  transform: translate(-50%, -13%);
  fill: none;
  stroke: var(--navy);
  stroke-width: 0.8;
  opacity: 0.55;
}

.fs-backdrop svg.side {
  left: 108%;
  mask-image: linear-gradient(#000 21%, transparent 28%);
}

@media (max-width: 960px) {
  .fs-backdrop svg.side {
    display: none;
  }
}
</style>
