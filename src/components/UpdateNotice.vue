<script setup lang="ts">
import { useRegisterSW } from 'virtual:pwa-register/vue'

// The browser keeps the app on the device and downloads a new version in the background.
// It is only used after asking, because loading it would empty a half-filled form.
const HOUR = 60 * 60 * 1000
const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, registration) {
    // An installed app can stay open for days.
    if (registration) setInterval(() => { if (navigator.onLine) void registration.update().catch(() => undefined) }, HOUR)
  },
})
</script>

<template>
  <v-snackbar v-model="needRefresh" timeout="-1" :close-on-back="false">
    A new version is ready.
    <template #actions>
      <v-btn variant="text" @click="needRefresh = false">Later</v-btn>
      <v-btn variant="tonal" @click="updateServiceWorker()">Update</v-btn>
    </template>
  </v-snackbar>
</template>
