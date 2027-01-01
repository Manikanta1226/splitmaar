<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { parseInviteCode } from '@/domain/inviteCode'
import AppSheet from './AppSheet.vue'

const open = defineModel<boolean>({ required: true })
const router = useRouter()
const typed = ref('')
const error = ref('')

watch(open, () => {
  typed.value = ''
  error.value = ''
})

async function submit() {
  const code = parseInviteCode(typed.value)
  if (!code) {
    error.value = 'An invite code has 10 letters and numbers. You can also paste the whole link.'
    return
  }
  open.value = false
  await router.push(`/join/${code}`)
}
</script>

<template>
  <AppSheet v-model="open" title="Join a group" form @submit="submit">
    <p class="muted mb-4">Ask a friend in the group for an invite. You can also just open the link they send you.</p>
    <v-text-field
      v-model="typed" label="Invite code or link" :error-messages="error" autofocus autocomplete="off" autocapitalize="characters"
      spellcheck="false" @update:model-value="error = ''" />
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat">Continue</v-btn>
    </template>
  </AppSheet>
</template>
