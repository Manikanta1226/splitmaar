<script setup lang="ts">
import { mdiCloudOffOutline } from '@mdi/js'
import { isOffline } from '@/connection'
import EmptyState from './EmptyState.vue'

// Grey shapes while something loads. Without a connection nothing will load, so it says that instead.
/** editing: the page is a form that starts from what is saved on the server now. */
withDefaults(defineProps<{ rows?: number; hero?: boolean; editing?: boolean }>(), { rows: 4 })
</script>

<template>
  <EmptyState
    v-if="isOffline" :icon="mdiCloudOffOutline" :title="editing ? 'You are offline' : 'Not saved on this device'"
    :text="editing ? 'Changes need a connection. This form opens as soon as you are online again.' : 'You have not opened this here before. It loads as soon as you are online again.'" />
  <div v-else class="stack" role="status" aria-label="Loading">
    <div v-if="hero" class="bone tall" />
    <div class="card pad stack">
      <div v-for="row in rows" :key="row" class="line">
        <div class="bone dot" />
        <div class="texts"><div class="bone text" /><div class="bone text short" /></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bone {
  border-radius: 10px;
  background: rgb(var(--v-theme-soft));
  animation: breathe 1.4s ease-in-out infinite alternate;
}

.tall {
  height: 190px;
  border-radius: 28px;
}

.line {
  display: flex;
  align-items: center;
  gap: 14px;
}

.dot {
  width: 44px;
  height: 44px;
  border-radius: 14px;
}

.texts {
  flex: 1;
  display: grid;
  gap: 8px;
}

.text {
  height: 14px;
}

.short {
  width: 55%;
}

@keyframes breathe {
  to {
    opacity: 0.45;
  }
}
</style>
