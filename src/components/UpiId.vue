<script setup lang="ts">
import { mdiContentCopy } from '@mdi/js'
import { ref } from 'vue'

/** main: copying it is the next thing to do. */
const props = defineProps<{ upiId: string; main?: boolean }>()
const emit = defineEmits<{ copied: []; error: [text: string] }>()

const isCopied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.upiId)
    isCopied.value = true
    emit('copied')
  } catch {
    emit('error', 'The UPI ID could not be copied. Select it and copy it yourself.')
  }
}
</script>

<template>
  <div class="d-flex align-center flex-wrap ga-2">
    <span class="upi-id">{{ upiId }}</span>
    <v-btn :variant="main ? 'flat' : 'tonal'" color="primary" :size="main ? 'large' : 'small'" :block="main" :prepend-icon="mdiContentCopy" @click="copy">
      <template v-if="isCopied">Copied</template>
      <slot v-else>Copy UPI ID</slot>
    </v-btn>
  </div>
</template>

<style scoped>
.upi-id {
  font-weight: 650;
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
