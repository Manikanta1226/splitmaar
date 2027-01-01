<script setup lang="ts">
// A small coloured square with an icon. It only decorates the text next to it.
withDefaults(defineProps<{ icon: string; color?: string; size?: number }>(), { color: undefined, size: 44 })
</script>

<template>
  <span class="tile" :style="{ '--tile': color, width: `${size}px`, height: `${size}px` }" aria-hidden="true">
    <v-icon :icon="icon" :size="Math.round(size * 0.52)" />
  </span>
</template>

<style scoped>
.tile {
  --mix: rgb(var(--v-theme-on-surface));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  border-radius: 32%;
  /* Older browsers that cannot mix colours show the plain one. */
  color: var(--tile, rgb(var(--v-theme-primary)));
  background: rgb(var(--v-theme-soft));
  /* Darker on a light page and lighter on a dark one, so that even yellow stands out. */
  color: color-mix(in srgb, var(--tile, rgb(var(--v-theme-primary))) 72%, var(--mix));
  background: color-mix(in srgb, var(--tile, rgb(var(--v-theme-primary))) 15%, rgb(var(--v-theme-surface)));
}
</style>
