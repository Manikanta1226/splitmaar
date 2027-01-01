<script setup lang="ts">
import { ref, watch } from 'vue'
import { changePassword } from '@/api/auth'
import { toMessage } from '@/api/errors'
import { requireConnection } from '@/connection'
import AppSheet from './AppSheet.vue'
import PasswordField from './PasswordField.vue'

const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ changed: [] }>()

const password = ref('')
const saving = ref(false)
const error = ref('')

watch(open, () => {
  password.value = ''
  error.value = ''
})

async function save() {
  if (password.value.length < 8 || password.value.length > 72) {
    error.value = 'Use 8 to 72 characters.'
    return
  }
  saving.value = true
  error.value = ''
  try {
    requireConnection()
    await changePassword(password.value)
    open.value = false
    emit('changed')
  } catch (cause) {
    error.value = toMessage(cause)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppSheet v-model="open" title="Change password" form @submit="save">
    <p class="mb-4">This signs you out on your other devices.</p>
    <PasswordField v-model="password" label="New password" autocomplete="new-password" :error-messages="error" />
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="saving">Save</v-btn>
    </template>
  </AppSheet>
</template>
