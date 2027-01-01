<script setup lang="ts">
import { mdiCloudAlertOutline, mdiCloudOffOutline } from '@mdi/js'
import { isOffline, isServerDown } from '@/connection'
</script>

<template>
  <div role="status" class="connection">
    <p v-if="isOffline || isServerDown" class="banner small">
      <v-icon :icon="isOffline ? mdiCloudOffOutline : mdiCloudAlertOutline" size="20" />
      <span v-if="isOffline"><strong>You are offline.</strong> You see what was saved on this device, and cannot change anything.</span>
      <span v-else><strong>The server does not answer.</strong> You may see older data. Try again in a few minutes.</span>
    </p>
  </div>
</template>

<style scoped>
.connection {
  position: sticky;
  top: 0;
  z-index: 4;
}

.banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: calc(var(--safe-top) + 9px) 16px 9px;
  background: rgb(var(--v-theme-on-background));
  color: rgb(var(--v-theme-background));
}
</style>
