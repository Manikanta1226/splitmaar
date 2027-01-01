<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import { saveBudget } from '@/api/personal'
import type { CurrencyCode } from '@/api/profile'
import type { BudgetStatus } from '@/composables/useBudgets'
import { useCategories } from '@/composables/useCategories'
import { useProfile } from '@/composables/useProfile'
import { parseMoney, toMoneyInput } from '@/domain/money'
import { formSchema } from '@/formSchema'
import { CURRENCIES } from '@/labels'
import { useSessionStore } from '@/stores/session'
import AmountField from './AmountField.vue'
import AppSheet from './AppSheet.vue'

// Sets a new budget, or changes the one that is passed in.
const open = defineModel<boolean>({ required: true })
/** taken: categories that already have a budget. Null is the one for all spending. */
const props = defineProps<{ budget?: BudgetStatus; taken: (string | null)[] }>()
const emit = defineEmits<{ saved: [] }>()

const session = useSessionStore()
const { profile } = useProfile()
const { activeCategories } = useCategories()

// A select cannot hold null as a choice, so all spending has a name of its own.
const ALL = 'all'
const choices = computed(() =>
  [{ value: ALL, title: 'All spending' }, ...activeCategories.value.map(({ id, name }) => ({ value: id, title: name }))]
    .filter(({ value }) => !props.taken.includes(value === ALL ? null : value)),
)

const { defineField, handleSubmit, resetForm } = useForm({
  validationSchema: formSchema(
    z.object({
      scope: z.string().min(1, 'Choose what it is for'),
      amount: z.string().refine((text) => (parseMoney(text) ?? 0n) > 0n, 'Enter an amount like 5000'),
      currency: z.enum(CURRENCIES),
    }),
  ),
  initialValues: { scope: '', amount: '', currency: 'INR' as CurrencyCode },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [scope, scopeProps] = defineField('scope', fieldOptions)
const [amount, amountProps] = defineField('amount', fieldOptions)
const [currency] = defineField('currency')

const error = ref('')
watch(open, (isOpen) => {
  if (!isOpen) return
  error.value = ''
  const { budget } = props
  resetForm({
    values: budget
      ? { scope: budget.categoryId ?? ALL, amount: toMoneyInput(budget.amount), currency: budget.currency }
      : { scope: choices.value[0]?.value ?? '', amount: '', currency: profile.value?.default_currency ?? 'INR' },
  })
})

const save = useMutation({
  mutationFn: (values: { scope: string; amount: string; currency: CurrencyCode }) =>
    saveBudget(session.userId!, {
      categoryId: values.scope === ALL ? null : values.scope, amount: parseMoney(values.amount)!, currency: values.currency,
    }),
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    open.value = false
    emit('saved')
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
const submit = handleSubmit((values) => save.mutate(values))
</script>

<template>
  <AppSheet v-model="open" :title="budget ? `Budget for “${budget.name}”` : 'Set a budget'" form @submit="submit">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <AmountField v-model="amount" label="Limit for each month" :currency="currency" :error-messages="amountProps['error-messages']" focus class="mb-6" />
    <div class="fields">
      <v-select v-if="!budget" v-model="scope" v-bind="scopeProps" :items="choices" label="For" class="half-field" />
      <v-select
        v-model="currency" :items="CURRENCIES" label="Currency" :hint="`Only spending in ${currency} counts`" persistent-hint class="half-field" />
    </div>
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="save.isPending.value">Save</v-btn>
    </template>
  </AppSheet>
</template>
