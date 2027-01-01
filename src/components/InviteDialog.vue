<script setup lang="ts">
import { mdiContentCopy, mdiShareVariant } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { ref, shallowRef, watch } from 'vue'
import { toMessage } from '@/api/errors'
import { createInvite, revokeInvites, type Group, type Member } from '@/api/groups'
import { formatTime } from '@/domain/dates'
import { canShare, share } from '@/platform/share'
import { useUiStore } from '@/stores/ui'
import AppSheet from './AppSheet.vue'
import QrCode from './QrCode.vue'

const open = defineModel<boolean>({ required: true })
/** With a guest, whoever uses the link takes over that guest. */
const props = defineProps<{ group: Group; guest?: Member }>()

const ui = useUiStore()
const error = ref('')
const onError = (cause: unknown) => (error.value = toMessage(cause))

/** As it was when this opened, so that the text stays the same while the window closes. */
const invited = shallowRef<Member>()
const { data: invite, mutate: create, isPending, reset } = useMutation({
  mutationFn: () => createInvite(props.group.id, invited.value?.id),
  onError,
})
const stop = useMutation({
  mutationFn: () => revokeInvites(props.group.id),
  onSuccess: () => {
    open.value = false
    ui.showToast('All invite links of this group have stopped working')
  },
  onError,
})

watch(open, (isOpen) => {
  if (!isOpen) return
  error.value = ''
  invited.value = props.guest
  reset()
  create()
  // Right after "Split with one person", this window is already open when it is made.
}, { immediate: true })

async function copy() {
  try {
    await navigator.clipboard.writeText(invite.value!.link)
    ui.showToast('Link copied')
  } catch {
    error.value = 'The link could not be copied. Select it and copy it yourself.'
  }
}

async function send() {
  try {
    await share({ title: props.group.name, text: `Join “${props.group.name}” on Splitmaar:`, url: invite.value!.link })
  } catch (cause) {
    onError(cause)
  }
}
</script>

<template>
  <AppSheet v-model="open" :title="invited ? `Invite ${invited.display_name}` : `Invite people to ${group.name}`">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <div v-if="isPending" class="wait" role="status" aria-label="Making an invite"><v-progress-circular indeterminate color="primary" /></div>
    <template v-else-if="invite">
      <p v-if="invited" class="mb-4">
        Send this link only to {{ invited.display_name }}. Whoever opens it first takes over this guest, with all expenses so far.
      </p>
      <QrCode :text="invite.link" label="QR code to join" class="mx-auto mb-2" />
      <p class="small muted text-center mb-4">Friends next to you can scan this with the camera.</p>
      <v-text-field :model-value="invite.link" label="Invite link" readonly hide-details class="mb-3" />
      <div class="actions mb-4">
        <v-btn v-if="canShare" color="primary" variant="flat" :prepend-icon="mdiShareVariant" @click="send">Share</v-btn>
        <v-btn color="primary" :variant="canShare ? 'tonal' : 'flat'" :prepend-icon="mdiContentCopy" @click="copy">Copy link</v-btn>
      </div>
      <p>Or type this code in the app: <strong class="code">{{ invite.code }}</strong></p>
      <p class="small muted mt-1">Works until {{ formatTime(invite.expiresAt) }}.</p>
    </template>
    <template #actions>
      <v-btn v-if="invite" color="error" variant="text" :loading="stop.isPending.value" @click="stop.mutate()">Stop all links</v-btn>
      <v-spacer />
      <v-btn variant="text" @click="open = false">Close</v-btn>
    </template>
  </AppSheet>
</template>

<style scoped>
.wait {
  display: grid;
  place-items: center;
  height: 320px;
}

.code {
  letter-spacing: 0.1em;
  user-select: all;
}
</style>
