<script setup lang="ts">
import { mdiOpenInNew } from '@mdi/js'
import { openApp, upiApps } from '@/platform/upi'
import SheetCard from './SheetCard.vue'
import UpiId from './UpiId.vue'

// What to do in the UPI app. What happened there is unknown, so this asks. Lives inside a dialog.
/** copied: the user pays to the copied UPI ID. Otherwise the payment is already filled in there. */
defineProps<{ upiId?: string | null; to: string; amount: string; copied: boolean; isSaving: boolean }>()
const emit = defineEmits<{ paid: []; notPaid: [] }>()
const error = defineModel<string>('error', { required: true })
</script>

<template>
  <SheetCard :title="`Pay ${to} ${amount}`">
    <ol v-if="copied && upiId" class="steps mb-5">
      <li>
        Open your UPI app.
        <div v-if="upiApps.length" class="d-flex flex-wrap ga-2 mt-2">
          <v-btn v-for="app in upiApps" :key="app.id" color="primary" variant="tonal" size="small" :append-icon="mdiOpenInNew" @click="openApp(app)">{{ app.name }}</v-btn>
        </div>
      </li>
      <li>
        Choose to pay a UPI ID, and paste this one:
        <UpiId :upi-id="upiId" class="mt-1" @error="error = $event">Copy again</UpiId>
      </li>
      <li>Check the name, and pay <strong>{{ amount }}</strong>.</li>
    </ol>
    <h3 class="mb-1">Did the payment go through?</h3>
    <p class="muted small">Splitmaar cannot see your payment, so check it in your UPI app first.{{ copied ? '' : ' If it did not work, choose No and copy the UPI ID.' }}</p>
    <template v-if="error" #notice><v-alert type="error" :text="error" /></template>
    <template #actions>
      <v-btn variant="text" :disabled="isSaving" @click="emit('notPaid')">No</v-btn>
      <v-btn color="primary" variant="flat" :loading="isSaving" @click="emit('paid')">Yes, record it</v-btn>
    </template>
  </SheetCard>
</template>

<style scoped>
.steps {
  display: grid;
  gap: 14px;
  padding-left: 20px;
}

.steps li::marker {
  font-weight: 700;
}
</style>
