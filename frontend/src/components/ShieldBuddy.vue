<!-- Kalkan karakteri: tanıtım sayfasının alt çizimindeki karakterin panel ve logo hâli.
     Yalnız süs; anlamı taşıyan metin her yerde yanında yazar. -->
<script setup>
import { useId } from 'vue'

defineProps({
  /** idle | reading | low | medium | high */
  mood: { type: String, default: 'idle' },
  /** Yalnız yüz (logo boyutu): kol, bacak ve balon çizilmez. */
  face: { type: Boolean, default: false },
})

const gradient = `buddy${useId()}`
</script>

<template>
  <svg
    class="fs-buddy"
    :class="[`fs-buddy--${mood}`, { 'fs-buddy--face': face }]"
    :viewBox="face ? '0 0 160 182' : '-74 -84 308 316'"
    aria-hidden="true"
  >
    <defs>
      <linearGradient :id="gradient" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="var(--buddy-1)" />
        <stop offset=".5" stop-color="var(--buddy-2)" />
        <stop offset="1" stop-color="var(--buddy-3)" />
      </linearGradient>
    </defs>

    <template v-if="!face">
      <g class="leg">
        <rect x="44" y="156" width="27" height="56" rx="13.5" fill="var(--buddy-4)" />
        <ellipse cx="59" cy="216" rx="19" ry="11" fill="var(--buddy-5)" />
      </g>
      <g class="leg">
        <rect x="89" y="156" width="27" height="56" rx="13.5" fill="var(--buddy-4)" />
        <ellipse cx="104" cy="216" rx="19" ry="11" fill="var(--buddy-5)" />
      </g>
    </template>

    <g class="body">
      <g v-if="!face" fill="none" stroke-width="20" stroke-linecap="round">
        <path d="M12 96C-10 112 -14 150 -6 172" stroke="var(--buddy-4)" />
        <path class="arm" d="M148 96C170 112 174 150 166 172" stroke="var(--buddy-4)" />
      </g>
      <path
        d="M80 6C104 24 130 32 154 34V98C154 150 118 172 80 176C42 172 6 150 6 98V34C30 32 56 24 80 6Z"
        :fill="`url(#${gradient})`"
      />
      <path
        d="M80 18C100 32 122 40 143 43"
        stroke="#fff"
        stroke-opacity=".55"
        stroke-width="4"
        stroke-linecap="round"
        fill="none"
      />
      <g fill="#ff6a52" opacity=".32">
        <ellipse cx="34" cy="108" rx="11" ry="6.5" />
        <ellipse cx="126" cy="108" rx="11" ry="6.5" />
      </g>
      <g class="look">
        <g class="eyes" fill="#0b1a17">
          <ellipse cx="56" cy="84" rx="9" ry="11.5" />
          <ellipse cx="104" cy="84" rx="9" ry="11.5" />
          <g fill="#fff">
            <circle cx="59.5" cy="79.5" r="3.2" />
            <circle cx="107.5" cy="79.5" r="3.2" />
          </g>
        </g>
      </g>
      <g fill="none" stroke="#0b1a17" stroke-width="5" stroke-linecap="round">
        <path v-if="mood === 'high'" d="M42 64Q52 56 64 60M118 64Q108 56 96 60" />
        <ellipse v-if="mood === 'high'" cx="80" cy="117" rx="7" ry="8" fill="#0b1a17" />
        <path v-else-if="mood === 'medium'" d="M68 115L93 112" />
        <path v-else-if="mood === 'reading'" d="M72 114H88" />
        <path v-else-if="mood === 'low'" d="M60 106Q80 128 100 106" />
        <path v-else d="M65 108Q80 121 95 108" />
      </g>
    </g>

    <g v-if="!face && mood !== 'idle'" :key="mood" class="bubble">
      <path
        transform="translate(150 -76) scale(4.6) translate(-12.5 -11.5)"
        :fill="mood === 'high' ? 'var(--red-700)' : 'var(--mark)'"
        d="M12.5 14.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-4.3l-4.2 3.6v-3.6h-.5a3 3 0 0 1-3-3z"
      />
      <g
        transform="translate(150 -76)"
        fill="none"
        :stroke="mood === 'high' ? 'var(--on-accent)' : '#1a1500'"
        stroke-width="7"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path v-if="mood === 'low'" d="M20 27l10 10 20-21" />
        <path v-else-if="mood === 'high'" d="M34.5 13V30M34.5 43V43.1" />
        <path
          v-else-if="mood === 'medium'"
          d="M26 20Q27 11 35 11Q44 12 43 20Q42 26 35 30M35 43V43.1"
        />
        <g v-else class="dots">
          <path d="M20 28V28.1" />
          <path d="M34.5 28V28.1" />
          <path d="M49 28V28.1" />
        </g>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.fs-buddy {
  display: block;
  overflow: visible;
}

/* yalnız hareket eden parçalar; hepsine verilirse transform özniteliği kayar */
.body,
.leg,
.arm,
.look,
.eyes,
.bubble,
.dots path {
  transform-box: fill-box;
}

/* logo boyutunda yüz seçilsin diye gözler büyür */
.fs-buddy--face .eyes {
  --eye: 1.4;
}

.body {
  transform-origin: 50% 100%;
}

.leg {
  transform-origin: 50% 0;
}

.arm {
  transform-origin: 0 0;
}

.look,
.eyes {
  transform-origin: center;
}

.eyes {
  transform: scale(var(--eye, 1));
}

.look {
  transition: transform 0.35s var(--ease);
}

.bubble {
  transform-origin: 10% 100%;
}

@media (prefers-reduced-motion: no-preference) {
  .eyes {
    animation: buddy-blink 5.5s infinite;
  }

  .body {
    animation: buddy-breathe 4.5s ease-in-out infinite;
  }

  .leg {
    animation: buddy-swing 3.2s ease-in-out infinite;
  }

  .leg:nth-of-type(2) {
    animation-delay: -1.6s;
  }

  .fs-buddy--idle .arm {
    animation: buddy-wave 6s ease-in-out 1s infinite;
  }

  .bubble {
    animation: buddy-pop 0.5s var(--ease) backwards;
  }

  .fs-buddy--reading .look {
    animation: buddy-read 1.5s ease-in-out infinite;
  }

  .fs-buddy--reading .dots path {
    animation: buddy-dot 0.9s ease-in-out infinite;
  }

  .fs-buddy--reading .dots path:nth-child(2) {
    animation-delay: 0.15s;
  }

  .fs-buddy--reading .dots path:nth-child(3) {
    animation-delay: 0.3s;
  }

  .fs-buddy--high .body {
    animation: buddy-shake 0.6s ease-in-out;
  }

  .fs-buddy--low .body {
    animation: buddy-hop 0.7s var(--ease);
  }

  a:hover > .fs-buddy .body {
    animation: buddy-hop 0.7s var(--ease);
  }
}

@keyframes buddy-blink {
  0%,
  93%,
  100% {
    transform: scale(var(--eye, 1));
  }

  96.5% {
    transform: scale(var(--eye, 1), 0.1);
  }
}

@keyframes buddy-breathe {
  50% {
    transform: scale(1.02, 0.98);
  }
}

@keyframes buddy-swing {
  50% {
    transform: rotate(7deg);
  }
}

@keyframes buddy-wave {
  0%,
  26%,
  100% {
    transform: none;
  }

  5%,
  13%,
  21% {
    transform: rotate(-118deg);
  }

  9%,
  17% {
    transform: rotate(-92deg);
  }
}

@keyframes buddy-pop {
  from {
    opacity: 0;
    transform: scale(0.3) rotate(-14deg);
  }
}

@keyframes buddy-read {
  0%,
  100% {
    transform: translate(-9px, 3px);
  }

  50% {
    transform: translate(9px, 3px);
  }
}

@keyframes buddy-dot {
  40% {
    transform: translateY(-6px);
  }
}

@keyframes buddy-shake {
  20%,
  60% {
    transform: rotate(-5deg);
  }

  40%,
  80% {
    transform: rotate(5deg);
  }
}

@keyframes buddy-hop {
  30% {
    transform: translateY(-13px) scale(0.97, 1.04);
  }

  65% {
    transform: scale(1.05, 0.94);
  }
}
</style>
