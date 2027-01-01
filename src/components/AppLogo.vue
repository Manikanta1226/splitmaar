<script setup lang="ts">
// The same drawing as public/icon.svg.
withDefaults(defineProps<{ size?: number; withName?: boolean }>(), { size: 36, withName: true })
</script>

<template>
  <span class="logo">
    <svg :width="size" :height="size" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#2B3BD1" />
      <path d="M30 13a19 19 0 0 0 0 38z" fill="#fff" />
      <path d="M34 15a19 19 0 0 1 0 38z" fill="#FFB31F" />
    </svg>
    <span v-if="withName" class="name">Splitmaar</span>
  </span>
</template>

<style scoped>
.logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.name {
  font-size: 1.375rem;
  line-height: 1;
  font-weight: 750;
  font-stretch: 114%;
  letter-spacing: -0.01em;
}
</style>
