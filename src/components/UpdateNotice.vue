<script setup lang="ts">
import { useRegisterSW } from 'virtual:pwa-register/vue'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { isOutdated } from '@/platform/newVersion'

// Whoever opens the website gets the newest version, see public/newest-page.js. A page that stayed open
// looks for one when the user comes back to it, and every hour.
const HOUR = 60 * 60 * 1000
const route = useRoute()
/** Undefined until the first time. After "Later" the notice does not come back. */
const isOpen = ref<boolean>()

/** Loading the page again would empty a form, or lose the question after a payment. */
const hasOpenWork = () => route.meta.focus || document.querySelector('form, [role="dialog"]') !== null
const reload = () => window.location.reload()

async function check(isBack = false) {
  // Without a connection there is always a next time.
  if (!(await isOutdated().catch(() => false))) return
  if (isBack && !hasOpenWork()) reload()
  else isOpen.value ??= true
}

// The copy for the time without a connection replaces itself. By default that would load every open page again.
useRegisterSW({ onNeedReload: () => void check() })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(true) })
setInterval(() => void check(), HOUR)
</script>

<template>
  <v-snackbar v-model="isOpen" timeout="-1" :close-on-back="false">
    A new version is ready.
    <template #actions>
      <v-btn variant="text" @click="isOpen = false">Later</v-btn>
      <v-btn variant="tonal" @click="reload">Update</v-btn>
    </template>
  </v-snackbar>
</template>
