<script setup lang="ts">
import { computed } from 'vue'
import { isPhone } from '@/platform/upi'
import QrCode from './QrCode.vue'
import UpiId from './UpiId.vue'

// The ways to pay one person by UPI: with an app on this phone, or by scanning a code with
// another one. There is no button that opens a UPI app with the payment filled in, because
// UPI apps have to refuse that between people.
const props = defineProps<{ upiId: string; link?: string; to: string; amount: string; canPay: boolean }>()
/** start: the user goes to their UPI app now. */
const emit = defineEmits<{ start: []; error: [text: string] }>()

const paysHere = computed(() => isPhone && props.canPay)
</script>

<template>
  <UpiId v-if="paysHere && link" :upi-id="upiId" main class="justify-center mb-4" @copied="emit('start')" @error="emit('error', $event)" />
  <template v-if="link">
    <QrCode :text="link" :label="`QR code to pay ${to} ${amount}`" class="mx-auto mb-2" />
    <p class="text-center mb-3">{{ paysHere ? 'Or scan this with another phone' : 'Scan it with any UPI app' }} to pay {{ to }} {{ amount }}.</p>
  </template>
  <UpiId v-if="!paysHere || !link" :upi-id="upiId" class="justify-center" @error="emit('error', $event)" />
</template>
