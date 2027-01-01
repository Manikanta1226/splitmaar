<script setup lang="ts">
import { computed } from 'vue'
import { formatMoney } from '@/domain/money'
import { MAX_BY_PICTURE } from '@/domain/upi'
import { googlePay, isPhone, payByPicture } from '@/platform/upi'
import QrCode from './QrCode.vue'
import UpiId from './UpiId.vue'

// The ways to pay one person by UPI: with an app on this phone, or by scanning a code with
// another one. There is no button that opens the link itself, because UPI apps have to
// refuse that between people.
const props = defineProps<{ upiId: string; link?: string; to: string; amount: bigint; canPay: boolean }>()
/** start: the user goes to their UPI app now. copied: and pays to the copied UPI ID there. */
const emit = defineEmits<{ start: [copied: boolean]; error: [text: string] }>()

const money = computed(() => formatMoney(props.amount, 'INR'))
const paysHere = computed(() => isPhone && props.canPay && props.link !== undefined)
const fitsPicture = computed(() => props.amount <= MAX_BY_PICTURE)

async function openGooglePay() {
  try {
    await payByPicture(googlePay.value!, props.link!)
    emit('start', false)
  } catch {
    emit('error', `${googlePay.value!.name} did not open. Copy the UPI ID instead.`)
  }
}
</script>

<template>
  <div v-if="paysHere" class="mb-5">
    <template v-if="googlePay && fitsPicture">
      <v-btn color="primary" variant="flat" size="large" block class="mb-4" @click="openGooglePay">Pay with {{ googlePay.name }}</v-btn>
      <p class="text-center mb-1">Or pay to the UPI ID in another app:</p>
    </template>
    <UpiId :upi-id="upiId" :main="!googlePay || !fitsPicture" class="justify-center" @copied="emit('start', true)" @error="emit('error', $event)" />
    <p v-if="googlePay && !fitsPicture" class="small muted text-center mt-2">{{ googlePay.name }} opens with everything filled in only up to {{ formatMoney(MAX_BY_PICTURE, 'INR') }}.</p>
  </div>
  <template v-if="link">
    <QrCode :text="link" :label="`QR code to pay ${to} ${money}`" class="mx-auto mb-2" />
    <p class="text-center mb-3">{{ paysHere ? 'Or scan this with another phone' : 'Scan it with any UPI app' }} to pay {{ to }} {{ money }}.</p>
  </template>
  <UpiId v-if="!paysHere" :upi-id="upiId" class="justify-center" @error="emit('error', $event)" />
</template>
