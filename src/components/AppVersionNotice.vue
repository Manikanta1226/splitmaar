<script setup lang="ts">
import { ref } from 'vue'
import { apkUrl, findNewVersion } from '@/platform/newVersion'

// Only in the Android app. A browser gets new versions by itself, see UpdateNotice.vue.
const version = ref('')
const isOpen = ref(false)
async function check() {
  // Without a connection there is always a next time.
  const found = await findNewVersion().catch(() => undefined)
  if (!found) return
  version.value = found
  isOpen.value = true
}
void check()
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check() })
</script>

<template>
  <v-snackbar v-model="isOpen" timeout="-1" :close-on-back="false">
    Splitmaar {{ version }} is out.
    <template #actions>
      <v-btn variant="text" @click="isOpen = false">Later</v-btn>
      <v-btn variant="tonal" :href="apkUrl" @click="isOpen = false">Download</v-btn>
    </template>
  </v-snackbar>
</template>
