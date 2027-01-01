<script setup lang="ts">
import { ref, watch } from 'vue'
import { signOut } from '@/api/auth'
import { toMessage } from '@/api/errors'
import { deleteAccount } from '@/api/profile'
import { requireConnection } from '@/connection'
import AppSheet from './AppSheet.vue'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ userId: string }>()

const typed = ref('')
const deleting = ref(false)
const error = ref('')

watch(open, () => {
  typed.value = ''
  error.value = ''
})

async function confirm() {
  deleting.value = true
  error.value = ''
  try {
    requireConnection()
    await deleteAccount(props.userId)
    await signOut()
  } catch (cause) {
    error.value = toMessage(cause)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <AppSheet v-model="open" title="Delete your account?">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <p>This cannot be undone.</p>
    <ul class="my-3 ml-5">
      <li>Your profile, personal expenses and budgets are deleted.</li>
      <li>In your groups you appear as “Deleted user”, so everyone else's balances stay correct.</li>
      <li>Groups where nobody else has an account are deleted.</li>
    </ul>
    <v-text-field v-model="typed" label="Type DELETE to confirm" autocomplete="off" hide-details class="mt-4" />
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn color="error" variant="flat" :disabled="typed !== 'DELETE'" :loading="deleting" @click="confirm">Delete account</v-btn>
    </template>
  </AppSheet>
</template>
