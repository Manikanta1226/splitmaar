<script setup lang="ts">
import { mdiCellphoneArrowDown } from '@mdi/js'
import { computed } from 'vue'
import { install, installOffer, isInstalled, isIos } from '@/platform/install'
import { apkUrl, isApkOffered } from '@/platform/newVersion'
import IconTile from './IconTile.vue'

// Ways to get Splitmaar onto this device: the Android app, or the website as an app where the browser can do that.
const canInstall = computed(() => !isInstalled && (installOffer.value !== undefined || isIos))
</script>

<template>
  <section v-if="isApkOffered || canInstall" class="card pad">
    <div class="d-flex align-center ga-4">
      <IconTile :icon="mdiCellphoneArrowDown" />
      <div>
        <h2>Install Splitmaar</h2>
        <p class="muted small">It opens from your home screen, in its own window, and shows your saved data without a connection.</p>
      </div>
    </div>
    <div class="stack mt-4">
      <v-btn v-if="installOffer && !isInstalled" color="primary" variant="flat" size="large" block @click="install">Install</v-btn>
      <template v-if="isApkOffered">
        <v-btn color="primary" variant="tonal" size="large" block :href="apkUrl">Download Android app</v-btn>
        <p class="small muted">Open the downloaded file on an Android phone. Android asks once whether your browser may install apps.</p>
      </template>
      <p v-if="isIos && !isInstalled">In Safari, press <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
    </div>
  </section>
</template>
