<script setup lang="ts">
import { encode } from 'uqr'
import { computed } from 'vue'

const props = defineProps<{ text: string; label: string }>()

const code = computed(() => {
  const { data, size } = encode(props.text, { border: 4 })
  // One square for each dark cell.
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
  return { path, size }
})
</script>

<template>
  <!-- Always dark on white, because many cameras cannot read a light code on a dark page. -->
  <svg class="qr" :viewBox="`0 0 ${code.size} ${code.size}`" role="img" :aria-label="label" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="#fff" />
    <path :d="code.path" fill="#000" />
  </svg>
</template>

<style scoped>
.qr {
  display: block;
  width: 100%;
  max-width: 220px;
  border-radius: 20px;
}
</style>
