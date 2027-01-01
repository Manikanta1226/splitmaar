<script setup lang="ts">
import { ref, watch } from 'vue'
import { toMessage } from '@/api/errors'
import { requireConnection } from '@/connection'
import AppSheet from './AppSheet.vue'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ title: string; text: string; confirmText: string; action: () => Promise<unknown> }>()

const busy = ref(false)
const error = ref('')
watch(open, () => (error.value = ''))

async function confirm() {
  busy.value = true
  error.value = ''
  try {
    requireConnection()
    await props.action()
    open.value = false
  } catch (cause) {
    error.value = toMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppSheet v-model="open" :title="title">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <p>{{ text }}</p>
    <slot />
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn color="error" variant="flat" :loading="busy" @click="confirm">{{ confirmText }}</v-btn>
    </template>
  </AppSheet>
</template>
