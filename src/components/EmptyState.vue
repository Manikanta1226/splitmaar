<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

// Shown where a list or a page has nothing. The button leads somewhere, or tells the parent.
defineProps<{ icon: string; title: string; text: string; actionText?: string; to?: RouteLocationRaw }>()
defineEmits<{ action: [] }>()
</script>

<template>
  <div class="empty">
    <span class="art" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <path class="left" d="M57 14a46 46 0 0 0 0 92z" />
        <path class="right" d="M63 22a46 46 0 0 1 0 92z" />
      </svg>
      <span class="disc"><v-icon :icon="icon" size="30" /></span>
    </span>
    <h2 class="heading-2">{{ title }}</h2>
    <p class="muted">{{ text }}</p>
    <v-btn v-if="actionText" color="primary" variant="flat" size="large" class="mt-3" :to="to" @click="$emit('action')">{{ actionText }}</v-btn>
    <slot />
  </div>
</template>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  max-width: 400px;
  margin-inline: auto;
  padding: 32px 16px;
  text-align: center;
}

.art {
  position: relative;
  width: 132px;
  margin-bottom: 12px;
}

.left {
  fill: rgba(var(--v-theme-primary), 0.16);
}

.right {
  fill: rgba(var(--v-theme-accent), 0.4);
}

.disc {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-primary));
  box-shadow: var(--card-shadow);
}
</style>
