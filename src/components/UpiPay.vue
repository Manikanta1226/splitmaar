<script setup lang="ts">
import { mdiCellphone, mdiContentCopy } from '@mdi/js'
import { ref } from 'vue'
import { canOpenUpiApps } from '@/platform/upi'
import QrCode from './QrCode.vue'

// Everything to pay one person by UPI. The app never learns what happened there, so the parent asks.
defineProps<{ upiId: string; link?: string; to: string; amount: string; canPay: boolean }>()
const emit = defineEmits<{ opened: []; error: [text: string] }>()

const copied = ref(false)
async function copy(upiId: string) {
  try {
    await navigator.clipboard.writeText(upiId)
    copied.value = true
  } catch {
    emit('error', 'The UPI ID could not be copied. Select it and copy it yourself.')
  }
}
</script>

<template>
  <template v-if="link">
    <v-btn v-if="canOpenUpiApps && canPay" color="primary" variant="flat" size="large" block :prepend-icon="mdiCellphone" class="mb-4" :href="link" @click="emit('opened')">
      Open a UPI app
    </v-btn>
    <QrCode :text="link" :label="`QR code to pay ${to} ${amount}`" class="mx-auto mb-2" />
    <p class="text-center mb-3">Scan it with any UPI app to pay {{ to }} {{ amount }}.</p>
  </template>
  <div class="d-flex align-center justify-center flex-wrap ga-2">
    <span class="upi-id">{{ upiId }}</span>
    <v-btn variant="tonal" color="primary" size="small" :prepend-icon="mdiContentCopy" @click="copy(upiId)">{{ copied ? 'Copied' : 'Copy UPI ID' }}</v-btn>
  </div>
  <p class="small muted text-center mt-2">If your UPI app refuses the link or the QR code, pay to this UPI ID yourself.</p>
</template>

<style scoped>
.upi-id {
  font-weight: 650;
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
