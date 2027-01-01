<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { toMessage } from '@/api/errors'
import type { Frequency } from '@/api/personal'
import { repeatExpense } from '@/api/repeats'
import { FREQUENCIES } from '@/labels'
import AppSheet from './AppSheet.vue'
import ChoiceChips from './ChoiceChips.vue'

// Makes an expense that is already there come back every week or month.
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ expenseId: string; description: string }>()
const emit = defineEmits<{ saved: [] }>()

const CHOICES = Object.entries(FREQUENCIES).map(([value, title]) => ({ value: value as Frequency, title }))
const frequency = ref<Frequency>('monthly')
// Kept until it is saved, so that trying again after a lost reply changes nothing.
let id = ''
const save = useMutation({
  mutationFn: () => repeatExpense(id, props.expenseId, frequency.value),
  onSuccess: () => {
    open.value = false
    emit('saved')
  },
})
watch(open, (isOpen) => {
  if (!isOpen) return
  id = crypto.randomUUID()
  save.reset()
})
</script>

<template>
  <AppSheet v-model="open" :title="`Repeat “${description}”`">
    <v-alert v-if="save.error.value" type="error" class="mb-4" :text="toMessage(save.error.value)" />
    <ChoiceChips v-model="frequency" label="How often" :items="CHOICES" class="mb-4" />
    <p class="muted">The app adds it again on each date for everyone, counted from the date of this expense. Each new one copies the latest, so you can change the amount at any time.</p>
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn color="primary" variant="flat" :loading="save.isPending.value" @click="save.mutate()">Repeat</v-btn>
    </template>
  </AppSheet>
</template>
