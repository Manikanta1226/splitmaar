<script setup lang="ts">
import { mdiMapMarkerQuestion } from '@mdi/js'
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <div class="page">
    <EmptyState :icon="mdiMapMarkerQuestion" title="Page not found" text="The link may be old or mistyped." action-text="Go to the app" to="/" />
  </div>
</template>
