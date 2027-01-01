<script setup lang="ts">
import { mdiArrowLeft } from '@mdi/js'
import { useGoBack } from '@/composables/useGoBack'

// The top of a screen that was opened from another one. The slot holds buttons on the right.
const props = defineProps<{ title: string; parent: string }>()
const goBack = useGoBack(() => props.parent)
</script>

<template>
  <header class="page-header">
    <v-btn :icon="mdiArrowLeft" variant="text" aria-label="Back" class="back" @click="goBack" />
    <h1>{{ title }}</h1>
    <slot />
  </header>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 52px;
  margin-bottom: 12px;
}

h1 {
  flex: 1;
  min-width: 0;
  font-size: 1.375rem;
}

.back {
  margin-left: -10px;
}
</style>
