<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { ref, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import { setGroupBudget, type Group } from '@/api/groups'
import { localDate } from '@/domain/dates'
import { parseMoney, toMoneyInput } from '@/domain/money'
import { formSchema } from '@/formSchema'
import AmountField from './AmountField.vue'
import AppSheet from './AppSheet.vue'

// What a trip or a home may cost all of its members together.
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ group: Group }>()
const emit = defineEmits<{ saved: [] }>()

const { defineField, handleSubmit, resetForm } = useForm({
  validationSchema: formSchema(
    z.object({
      amount: z.string().refine((text) => (parseMoney(text) ?? 0n) > 0n, 'Enter an amount like 50000'),
      until: z.string().nullable().refine((date) => !date || (date >= localDate() && date <= '2100-01-01'), 'Choose a day from today on'),
    }),
  ),
  initialValues: { amount: '', until: '' as string | null },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [amount, amountProps] = defineField('amount', fieldOptions)
const [until, untilProps] = defineField('until', fieldOptions)

const error = ref('')
watch(open, (isOpen) => {
  if (!isOpen) return
  error.value = ''
  const { budget, budget_until: last } = props.group
  resetForm({ values: { amount: budget ? toMoneyInput(budget) : '', until: last && last >= localDate() ? last : '' } })
})

const save = useMutation({
  mutationFn: (budget: { amount: bigint | null; until: string | null }) => setGroupBudget(props.group.id, budget.amount, budget.until),
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    open.value = false
    emit('saved')
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
const submit = handleSubmit((values) => save.mutate({ amount: parseMoney(values.amount), until: values.until || null }))
</script>

<template>
  <AppSheet v-model="open" title="Budget for the group" form @submit="submit">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <AmountField v-model="amount" label="All of you together" :currency="group.currency" :error-messages="amountProps['error-messages']" focus class="mb-6" />
    <v-text-field
      v-model="until" v-bind="untilProps" type="date" label="Last day (optional)" hint="Then you also see what is left for each day" persistent-hint
      max="2100-01-01" />
    <template #actions>
      <v-btn v-if="group.budget" color="error" variant="text" :disabled="save.isPending.value" @click="save.mutate({ amount: null, until: null })">Remove</v-btn>
      <v-spacer />
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="save.isPending.value">Save</v-btn>
    </template>
  </AppSheet>
</template>
