<script setup lang="ts">
import { useDisplay } from 'vuetify'

// Slides up from the bottom on a phone, where a thumb reaches it, and is a window in the middle elsewhere.
const open = defineModel<boolean>({ required: true })
withDefaults(defineProps<{ persistent?: boolean; width?: number }>(), { width: 460 })
const { smAndDown } = useDisplay()
</script>

<template>
  <v-dialog
    v-model="open" scrollable :persistent="persistent" :width="smAndDown ? '100%' : width" :class="{ 'from-bottom': smAndDown }"
    :transition="smAndDown ? 'dialog-bottom-transition' : 'dialog-transition'">
    <slot />
  </v-dialog>
</template>

<style>
:root .from-bottom.v-dialog > .v-overlay__content {
  align-self: flex-end;
  max-width: 100%;
  max-height: calc(100% - var(--safe-top) - 24px);
  margin: 0;
}

.from-bottom .sheet {
  border-radius: 28px 28px 0 0;
}
</style>
