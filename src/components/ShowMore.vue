<script setup lang="ts">
import { isOffline } from '@/connection'

// Loads the next page of a list. loading: the list is loading anything at all. Asking for a page
// while the list reloads would cancel the reload, and its changes would be missing.
defineProps<{ loading: boolean }>()
</script>

<template>
  <v-btn block variant="tonal" size="large" :loading="loading" :disabled="isOffline">Show more</v-btn>
</template>
