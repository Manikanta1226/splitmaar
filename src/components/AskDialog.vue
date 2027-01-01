<script setup lang="ts">
import { mdiBellRing, mdiContentCopy, mdiShareVariant, mdiWhatsapp } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { toMessage } from '@/api/errors'
import { remind } from '@/api/friends'
import { useProfile } from '@/composables/useProfile'
import { isOffline } from '@/connection'
import { formatMoney } from '@/domain/money'
import { requestText } from '@/domain/summaryText'
import { upiLink } from '@/domain/upi'
import { canShare, share } from '@/platform/share'
import { useUiStore } from '@/stores/ui'
import AppSheet from './AppSheet.vue'
import QrCode from './QrCode.vue'

// Asks one person for money: a code to scan, a message to send, or a note in the app.
const open = defineModel<boolean>({ required: true })
const props = defineProps<{
  name: string
  amount: bigint
  currency: string
  /** Left out for several groups at once. */
  groupName?: string
  /** Who gets the note in the app. A guest cannot get one. */
  memberId?: string
}>()

const ui = useUiStore()
const { profile } = useProfile()
const money = computed(() => formatMoney(props.amount, props.currency))
const isInr = computed(() => props.currency === 'INR')
const link = computed(() => {
  const { upi_id: upiId, display_name: name } = profile.value ?? {}
  return upiId && name && isInr.value ? upiLink({ upiId, name, amount: props.amount, note: props.groupName ?? '' }) : undefined
})

/** What the user made of the message, once they change it. */
const edited = ref<string>()
const text = computed({
  get: () => edited.value ?? requestText({ name: props.name, amount: props.amount, currency: props.currency, groupName: props.groupName, upiId: profile.value?.upi_id }),
  set: (value) => (edited.value = value),
})
const error = ref('')
watch(open, () => {
  edited.value = undefined
  error.value = ''
})

async function send() {
  error.value = ''
  try {
    if (canShare) return await share({ title: 'Splitmaar', text: text.value })
    await navigator.clipboard.writeText(text.value)
    ui.showToast('Message copied')
  } catch (cause) {
    error.value = toMessage(cause)
  }
}

const reminder = useMutation({
  mutationFn: () => remind(props.memberId!),
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    open.value = false
    ui.showToast(`${props.name} sees it in Splitmaar`)
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
</script>

<template>
  <AppSheet v-model="open" :title="`Ask ${name} for ${money}`">
    <template v-if="link">
      <QrCode :text="link" :label="`QR code to pay you ${money}`" class="mx-auto mb-2" />
      <p class="small muted text-center mb-4">{{ name }} can scan this with any UPI app.</p>
    </template>
    <p v-else-if="isInr" class="mb-4"><RouterLink to="/profile" class="link">Add your UPI ID to your profile</RouterLink>, and this shows a QR code to pay you.</p>
    <v-textarea v-model="text" label="Message" rows="3" auto-grow hide-details variant="outlined" class="mb-3" />
    <div class="actions">
      <v-btn color="primary" variant="flat" :prepend-icon="mdiWhatsapp" :href="`https://wa.me/?text=${encodeURIComponent(text)}`" target="_blank" rel="noopener">WhatsApp</v-btn>
      <v-btn color="primary" variant="tonal" :prepend-icon="canShare ? mdiShareVariant : mdiContentCopy" @click="send">{{ canShare ? 'Share' : 'Copy' }}</v-btn>
      <v-btn v-if="memberId" color="primary" variant="tonal" :prepend-icon="mdiBellRing" :disabled="isOffline" :loading="reminder.isPending.value" @click="reminder.mutate()">
        Remind in the app
      </v-btn>
    </div>
    <v-alert v-if="error" type="error" class="mt-4" :text="error" />
    <template #actions><v-btn variant="text" @click="open = false">Close</v-btn></template>
  </AppSheet>
</template>
