<script setup lang="ts">
// A moment of joy when nobody owes anything any more. Only decoration, and left out for people who asked for less motion.
const COLORS = ['#FFB31F', '#4457E8', '#0A7547', '#BE185D', '#0E7490']
const pieces = Array.from({ length: 48 }, (_, id) => ({
  id,
  style: {
    left: `${Math.random() * 100}%`,
    background: COLORS[id % COLORS.length],
    '--drift': `${Math.random() * 160 - 80}px`,
    '--turn': `${Math.random() * 900 - 450}deg`,
    animationDuration: `${1.6 + Math.random() * 1.2}s`,
    animationDelay: `${Math.random() * 0.35}s`,
  },
}))
</script>

<template>
  <div class="confetti" aria-hidden="true"><i v-for="piece in pieces" :key="piece.id" :style="piece.style" /></div>
</template>

<style scoped>
.confetti {
  position: fixed;
  inset: 0;
  z-index: 3000;
  overflow: hidden;
  pointer-events: none;
}

i {
  position: absolute;
  top: -24px;
  width: 9px;
  height: 15px;
  border-radius: 2px;
  animation: fall 2s cubic-bezier(0.3, 0.2, 0.7, 1) both;
}

@keyframes fall {
  80% {
    opacity: 1;
  }

  to {
    opacity: 0;
    transform: translate(var(--drift), 105vh) rotate(var(--turn));
  }
}

@media (prefers-reduced-motion: reduce) {
  .confetti {
    display: none;
  }
}
</style>
