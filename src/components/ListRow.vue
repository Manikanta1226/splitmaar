<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

// One line of a list: a picture, a title with details under it, and something on the right. With "to", all of it is a link.
defineProps<{ title: string; to?: RouteLocationRaw }>()
defineSlots<{ start?: () => unknown; default?: () => unknown; end?: () => unknown }>()
</script>

<template>
  <component :is="to ? RouterLink : 'div'" :to="to" class="row" :class="{ press: to }">
    <slot name="start" />
    <span class="main">
      <span class="title">{{ title }}</span>
      <span v-if="$slots.default" class="details small muted"><slot /></span>
    </span>
    <span v-if="$slots.end" class="end"><slot name="end" /></span>
  </component>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 9px 12px;
  border-radius: 18px;
  color: inherit;
  text-decoration: none;
}

@media (max-width: 339px) {
  .row {
    gap: 10px;
  }
}

a.row:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.main {
  flex: 1 1 0;
  /* Room for a name. When it gets tight, the text on the right wraps first. */
  min-width: 72px;
  display: grid;
  gap: 1px;
}

.title {
  font-weight: 650;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.details {
  overflow-wrap: anywhere;
}

.end {
  flex: 0 1 auto;
  max-width: 55%;
  text-align: right;
}
</style>
