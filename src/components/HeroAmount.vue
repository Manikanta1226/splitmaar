<script setup lang="ts">
// The one number a screen is about. It is as large as its length and the space allow, so it is never cut off.
defineProps<{ text: string }>()
</script>

<template>
  <div class="space"><div class="number" :style="{ '--length': text.length }">{{ text }}</div></div>
</template>

<style scoped>
.space {
  flex: 1;
  container-type: inline-size;
}

.number {
  /* One character of this font is at most 0.65 of its size wide. */
  font-size: clamp(1rem, calc(100cqi / (var(--length) * 0.65)), 2.875rem);
  line-height: 1.15;
  font-weight: 750;
  font-stretch: 118%;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
