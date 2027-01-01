<script setup lang="ts">
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { z } from 'zod'
import type { Frequency, PaymentMethod, PersonalDetails } from '@/api/personal'
import type { CurrencyCode } from '@/api/profile'
import { useCategories } from '@/composables/useCategories'
import { isOffline } from '@/connection'
import { formatDate, localDate } from '@/domain/dates'
import { guessCategory } from '@/domain/guessCategory'
import { parseMoney, toMoneyInput } from '@/domain/money'
import { formSchema } from '@/formSchema'
import { CURRENCIES, FREQUENCIES, PAYMENT_METHODS } from '@/labels'
import AmountField from './AmountField.vue'
import CategoriesDialog from './CategoriesDialog.vue'
import CategoryPicker from './CategoryPicker.vue'
import ChoiceChips from './ChoiceChips.vue'

export interface PersonalFormResult extends PersonalDetails {
  spentOn: string
  repeat: Frequency | 'never'
  endOn: string | null
}

/**
 * new: an expense, which can repeat. edit: one existing expense. rule: what a recurring
 * expense creates from now on; its first date and rhythm are fixed.
 * Filled in once, when it appears. The parent shows a new form to load a newer version.
 * It gives back the version it started from: saving with a newer one, loaded behind an
 * open form, would silently undo a change made on another device.
 */
const props = defineProps<{
  mode: 'new' | 'edit' | 'rule'
  initial: Partial<PersonalFormResult> & { version?: number }
  defaultCurrency: CurrencyCode
  saving: boolean
  error: string
  isConflict?: boolean
}>()
const emit = defineEmits<{ submit: [result: PersonalFormResult, version?: number]; reload: [] }>()

const { initial } = props
const { activeCategories, categories } = useCategories()
// A removed category can stay on an expense that already has it.
const choices = computed(() => (categories.value ?? []).filter((category) => !category.archived_at || category.id === initial.categoryId))
// The last standard category is "Other".
const standard = activeCategories.value.filter((category) => !category.owner_id)
const other = standard.at(-1)?.id ?? ''
const guess = (text: string) => standard.find((category) => category.icon === guessCategory(text))?.id ?? other

const REPEAT = [{ value: 'never' as const, title: 'Never' }, ...Object.entries(FREQUENCIES).map(([value, title]) => ({ value: value as Frequency, title }))]
const METHODS = [...PAYMENT_METHODS, { value: 'none' as const, title: 'Not set' }]

const today = localDate()
const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
const isDate = (date: string) => date >= '2000-01-01' && date <= '2100-01-01'

const { defineField, handleSubmit } = useForm({
  validationSchema: formSchema(
    z
      .object({
        amount: z.string().refine((text) => (parseMoney(text) ?? 0n) > 0n, 'Enter an amount like 250 or 250.50'),
        currency: z.enum(CURRENCIES),
        description: z.string().trim().max(200, 'Use at most 200 characters'),
        categoryId: z.string(),
        paymentMethod: z.enum(PAYMENT_METHODS.map((method) => method.value)).nullable(),
        spentOn: z.string().refine(isDate, 'Choose a date'),
        repeat: z.enum(['never', 'weekly', 'monthly']),
        endOn: z.string().nullable(),
      })
      .superRefine(({ spentOn, repeat, endOn }, context) => {
        if (repeat === 'never') return
        // Every missed date is created at once, so a mistyped year would fill the list.
        if (props.mode === 'new' && spentOn < yearAgo) {
          context.addIssue({ code: 'custom', path: ['spentOn'], message: 'A repeating expense can start at most a year ago' })
        }
        if (endOn && !(isDate(endOn) && endOn >= spentOn)) {
          context.addIssue({ code: 'custom', path: ['endOn'], message: `Choose a date from ${isDate(spentOn) ? formatDate(spentOn) : 'the first date'}` })
        }
      }),
  ),
  initialValues: {
    amount: initial.amount === undefined ? '' : toMoneyInput(initial.amount),
    currency: initial.currency ?? props.defaultCurrency,
    description: initial.description ?? '',
    categoryId: initial.categoryId ?? guess(initial.description ?? ''),
    paymentMethod: (initial.paymentMethod ?? null) as PaymentMethod | null,
    spentOn: initial.spentOn ?? today,
    repeat: initial.repeat ?? ('never' as const),
    endOn: initial.endOn ?? '',
  },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [amount, amountProps] = defineField('amount', fieldOptions)
const [currency] = defineField('currency')
const [description, descriptionProps] = defineField('description', fieldOptions)
const [categoryId] = defineField('categoryId')
const [paymentMethod] = defineField('paymentMethod')
const [spentOn, spentOnProps] = defineField('spentOn', fieldOptions)
const [repeat] = defineField('repeat')
const [endOn, endOnProps] = defineField('endOn', fieldOptions)

/** Follows what is typed until the user picks one. */
const isPicked = ref(initial.categoryId !== undefined)
watch(description, (text) => { if (!isPicked.value) categoryId.value = guess(text) })
const method = computed({
  get: () => paymentMethod.value ?? 'none',
  set: (value) => (paymentMethod.value = value === 'none' ? null : value),
})

const categoriesOpen = ref(false)
function onCategoryAdded(id: string) {
  categoryId.value = id
  isPicked.value = true
}

const submit = handleSubmit((values) =>
  emit('submit', { ...values, amount: parseMoney(values.amount)!, endOn: values.repeat === 'never' ? null : values.endOn || null }, initial.version),
)
</script>

<template>
  <form novalidate class="stack" @submit.prevent="submit">
    <div class="card pad">
      <AmountField v-model="amount" :currency="currency" :error-messages="amountProps['error-messages']" :focus="mode === 'new' && !amount" class="mt-2 mb-6" />
      <v-text-field v-model="description" v-bind="descriptionProps" label="Note (optional)" placeholder="Lunch" autocomplete="off" />
      <div class="fields">
        <CategoryPicker v-model="categoryId" :categories="choices" editable @picked="isPicked = true" @edit="categoriesOpen = true" />
        <v-text-field
          v-if="mode !== 'rule'" v-model="spentOn" v-bind="spentOnProps" type="date" label="Date" min="2000-01-01" max="2100-01-01" class="half-field" />
      </div>
      <v-select v-model="currency" :items="CURRENCIES" label="Currency" density="comfortable" hide-details />
    </div>

    <div class="card pad">
      <h2 class="mb-3">Paid with</h2>
      <ChoiceChips v-model="method" label="Paid with" :items="METHODS" />
    </div>

    <div v-if="mode !== 'edit'" class="card pad">
      <template v-if="mode === 'new'">
        <h2 class="mb-3">Repeat</h2>
        <ChoiceChips v-model="repeat" label="Repeat" :items="REPEAT" />
        <p v-if="repeat !== 'never'" class="small muted mt-3">The app adds it for you on each date.</p>
      </template>
      <v-text-field
        v-if="repeat !== 'never'" v-model="endOn" v-bind="endOnProps" type="date" label="Last date (optional)" min="2000-01-01" max="2100-01-01"
        hide-details="auto" :class="{ 'mt-4': mode === 'new' }" />
    </div>

    <v-alert v-if="error" type="error" :text="error">
      <template v-if="isConflict" #append><v-btn variant="tonal" @click="emit('reload')">Load the latest</v-btn></template>
    </v-alert>
    <div class="form-actions">
      <v-btn type="submit" color="primary" variant="flat" size="x-large" block :disabled="isOffline" :loading="saving">{{ mode === 'new' ? 'Save' : 'Save changes' }}</v-btn>
    </div>
  </form>
  <CategoriesDialog v-model="categoriesOpen" @added="onCategoryAdded" />
</template>
