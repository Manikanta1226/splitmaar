<script setup lang="ts">
import { mdiCamera, mdiCloudSearchOutline, mdiLineScan } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import { lookUpRate } from '@/api/exchangeRate'
import { fetchRates, receiptUrl, removeOldReceipts, saveExpense, uploadReceipt, type Expense } from '@/api/expenses'
import { setUsualSplit, type Group } from '@/api/groups'
import type { Frequency } from '@/api/personal'
import { repeatExpense } from '@/api/repeats'
import { isOffline } from '@/connection'
import { formatDate, localDate } from '@/domain/dates'
import { convert, parseRate, rateText, type OriginalAmount } from '@/domain/exchange'
import { draftFromSplit, newDraft, readDraft, toUsualSplit, withUsualSplit, type ExpenseSplit, type SplitDraft } from '@/domain/expenseDraft'
import { guessCategory } from '@/domain/guessCategory'
import { formatMoney, parseMoney, toMoneyInput } from '@/domain/money'
import { formSchema } from '@/formSchema'
import { FREQUENCIES } from '@/labels'
import { readBill } from '@/platform/readBill'
import type { Prefill } from '@/stores/prefill'
import AmountField from './AmountField.vue'
import CategoryPicker from './CategoryPicker.vue'
import ChoiceChips from './ChoiceChips.vue'
import CurrencyChips from './CurrencyChips.vue'
import PhotoPicker from './PhotoPicker.vue'
import SplitEditor, { type Person } from './SplitEditor.vue'

// Filled in once, when it appears. The parent shows a new form to load a newer version.
const props = defineProps<{
  group: Group
  members: Person[]
  myId: string
  categories: { id: string; name: string; icon: string }[]
  /** The one that is edited. */
  expense?: Expense
  /** An earlier one, to add the same again today. */
  copyOf?: Expense
  prefill?: Prefill
}>()
const emit = defineEmits<{ saved: []; reload: [] }>()

/**
 * What the form started from. props.expense can be refreshed behind an open form, and
 * saving with that newer version would silently undo someone else's change.
 */
const opened = props.expense
const source = opened ?? props.copyOf
const { prefill } = props

// Made here and not by the server, so pressing Save again after a lost reply adds nothing twice.
const id = opened?.id ?? crypto.randomUUID()

// The last default category is "Other".
const other = props.categories.at(-1)?.id ?? ''
const guess = (text: string) => props.categories.find((category) => category.icon === guessCategory(text))?.id ?? other

const { defineField, handleSubmit } = useForm({
  validationSchema: formSchema(
    z.object({
      amount: z.string().refine((text) => (parseMoney(text) ?? 0n) > 0n, 'Enter an amount like 250 or 250.50'),
      description: z.string().trim().min(1, 'Say what it was for').max(200, 'Use at most 200 characters'),
      spentOn: z.string().refine((date) => date >= '2000-01-01' && date <= '2100-01-01', 'Choose a date'),
      categoryId: z.string(),
      currency: z.string(),
      rate: z.string(),
    }).refine(({ currency, rate }) => currency === props.group.currency || parseRate(rate) !== null, { path: ['rate'], message: 'Enter a rate like 2.75' }),
  ),
  initialValues: {
    amount: source ? toMoneyInput(source.original?.amount ?? source.split.total) : prefill?.amount ? toMoneyInput(prefill.amount) : '',
    description: source?.description ?? prefill?.description ?? '',
    spentOn: opened?.spentOn ?? prefill?.spentOn ?? localDate(),
    categoryId: source?.categoryId ?? prefill?.categoryId ?? guess(prefill?.description ?? ''),
    currency: source?.original?.currency ?? prefill?.currency ?? props.group.currency,
    rate: source?.original ? rateText(source.original.rate) : '',
  },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [amount, amountProps] = defineField('amount', fieldOptions)
const [description, descriptionProps] = defineField('description', fieldOptions)
const [spentOn, spentOnProps] = defineField('spentOn', fieldOptions)
const [categoryId] = defineField('categoryId')
const [currency] = defineField('currency')
const [rate, rateProps] = defineField('rate', fieldOptions)

/** Follows what is typed until the user picks one. */
const isPicked = ref(Boolean(source ?? prefill?.categoryId))
watch(description, (text) => { if (!isPicked.value) categoryId.value = guess(text) })

// Another currency -----------------------------------------------------------
// The bill is typed as it was paid. What counts in the group is that amount times the rate.

const money = (value: bigint, code: string = props.group.currency) => formatMoney(value, code)
const isForeign = computed(() => currency.value !== props.group.currency)
const { data: rates } = useQuery({ queryKey: computed(() => ['group', props.group.id, 'rates']), queryFn: () => fetchRates(props.group.id) })
const isRateTyped = ref(rate.value !== '')
const lookUp = useMutation({
  mutationFn: () => lookUpRate(currency.value, props.group.currency, spentOn.value < localDate() ? spentOn.value : undefined),
  onSuccess: (found) => {
    rate.value = rateText(found.rate)
    isRateTyped.value = true
  },
})

// The rate of the last bill is a good start. It can arrive after the currency was chosen.
watch([currency, rates], ([code], [before]) => {
  if (before !== undefined && code !== before) {
    isRateTyped.value = false
    lookUp.reset()
  }
  const last = rates.value?.get(code)
  if (!isRateTyped.value) rate.value = last ? rateText(last) : ''
}, { immediate: true })

const typed = computed(() => parseMoney(amount.value))
const original = computed<OriginalAmount | null>(() => {
  const value = parseRate(rate.value)
  return isForeign.value && typed.value && value ? { currency: currency.value, amount: typed.value, rate: value } : null
})
const total = computed(() => (isForeign.value ? original.value && convert(original.value.amount, original.value.rate) : typed.value))

// Split ----------------------------------------------------------------------

const memberIds = props.members.map((member) => member.id)
function firstDraft(): SplitDraft {
  if (source) return draftFromSplit(source.split, () => crypto.randomUUID())
  const start = newDraft(prefill?.payerId ?? props.myId, prefill?.included ?? memberIds)
  // They are there as soon as someone chooses to split by items.
  start.items = (prefill?.items ?? []).map((item) => ({ id: crypto.randomUUID(), name: item.name, amount: toMoneyInput(item.amount), memberIds: [] }))
  return prefill?.included ? start : withUsualSplit(start, props.group.usual_split, memberIds)
}
const draft = ref<SplitDraft>(firstDraft())
const result = computed(() => readDraft(total.value, draft.value, props.group.currency))

/** The split on the screen as a rule for later, when it can be one and is not the rule already. */
const newUsualSplit = computed(() => {
  const { split } = result.value
  const usual = split && !opened ? toUsualSplit(split, memberIds) : undefined
  const isSame = JSON.stringify(sorted(usual)) === JSON.stringify(sorted(props.group.usual_split))
  return isSame ? undefined : usual
})
const sorted = (usual: typeof props.group.usual_split | undefined) => usual && [usual.method, memberIds.map((id) => usual.values[id] ?? 0)]
const isUsual = ref(false)

// Repeat ---------------------------------------------------------------------

const REPEAT = [{ value: 'never' as const, title: 'Never' }, ...Object.entries(FREQUENCIES).map(([value, title]) => ({ value: value as Frequency, title }))]
const repeat = ref<Frequency | 'never'>('never')
const repeatId = crypto.randomUUID()

// Receipt --------------------------------------------------------------------

const photoPicker = useTemplateRef('photoPicker')
const receiptPath = ref(opened?.receiptPath ?? null)
/** Chosen, but not uploaded yet. */
const newReceipt = shallowRef<{ file: Blob; previewUrl: string }>()
if (prefill?.receipt) newReceipt.value = { file: prefill.receipt, previewUrl: URL.createObjectURL(prefill.receipt) }
const savedReceipt = useQuery({
  queryKey: computed(() => ['receipt', receiptPath.value]),
  queryFn: () => receiptUrl(receiptPath.value!),
  enabled: () => receiptPath.value !== null && !newReceipt.value,
})
const receiptImage = computed(() => newReceipt.value?.previewUrl ?? (receiptPath.value ? savedReceipt.data.value : undefined))

function setReceipt(file?: Blob) {
  if (newReceipt.value) URL.revokeObjectURL(newReceipt.value.previewUrl)
  newReceipt.value = file && { file, previewUrl: URL.createObjectURL(file) }
  receiptPath.value = null
}
// Only fills what is still empty, so nothing that was typed gets lost.
const scanned = ref(prefill?.items?.length ?? 0)
const scanPercent = ref(0)
const scan = useMutation({
  mutationFn: (file: Blob) => readBill(file, (percent) => (scanPercent.value = percent)),
  // Works without a connection once its files are on the device.
  onMutate: () => (scanPercent.value = 0),
  onSuccess: (receipt) => {
    if (!amount.value && receipt.total) amount.value = toMoneyInput(receipt.total)
    if (!description.value) description.value = receipt.shop
    if (receipt.date && spentOn.value === localDate()) spentOn.value = receipt.date
    if (draft.value.items.every((item) => !item.name && !item.amount)) {
      draft.value.items = receipt.items.map((item) => ({ id: crypto.randomUUID(), name: item.name, amount: toMoneyInput(item.amount), memberIds: [] }))
      scanned.value = receipt.items.length
    }
  },
})
const scanText = computed(() => {
  if (scan.isError.value) return 'This photo could not be read.'
  if (!scan.data.value) return ''
  return scan.data.value.total === null ? 'The total could not be read. Type it above.' : 'Done. Check the amount, the name and the date above.'
})
onBeforeUnmount(() => newReceipt.value && URL.revokeObjectURL(newReceipt.value.previewUrl))

// Saving ---------------------------------------------------------------------

const error = ref('')
const isConflict = ref(false)

const save = useMutation({
  mutationFn: async (details: { description: string; spentOn: string; categoryId: string; split: ExpenseSplit }) => {
    // Uploaded once: a second try after an error sends the same path again.
    if (newReceipt.value && !receiptPath.value) receiptPath.value = await uploadReceipt(props.group.id, id, newReceipt.value.file)
    await saveExpense(props.group.id, id, opened?.version, { ...details, original: original.value, receiptPath: receiptPath.value })
    if (repeat.value !== 'never') await repeatExpense(repeatId, id, repeat.value)
    if (isUsual.value && newUsualSplit.value !== undefined) await setUsualSplit(props.group.id, newUsualSplit.value)
    if (opened?.receiptPath && opened.receiptPath !== receiptPath.value) {
      // The expense is saved by now. A photo left behind only takes up space.
      await removeOldReceipts(props.group.id, id, receiptPath.value).catch(() => undefined)
    }
  },
  onMutate: () => {
    error.value = ''
    isConflict.value = false
  },
  onSuccess: () => emit('saved'),
  onError: (cause) => {
    error.value = toMessage(cause)
    isConflict.value = (cause as { code?: string }).code === 'SK001'
  },
})
const submit = handleSubmit(({ description, spentOn, categoryId }) => {
  const { split } = result.value
  if (split) save.mutate({ description, spentOn, categoryId, split })
})
</script>

<template>
  <form novalidate class="stack" @submit.prevent="submit">
    <v-alert v-if="expense?.repeat" type="info" density="compact" text="This bill repeats. Each new one copies the latest, so a change to the latest one counts from the next date on." />
    <div class="card pad">
      <AmountField v-model="amount" :currency="currency" :error-messages="amountProps['error-messages']" :focus="!expense && !amount" class="mt-2 mb-5" />
      <v-text-field v-model="description" v-bind="descriptionProps" label="What was it for?" placeholder="Dinner" autocomplete="off" />
      <div class="fields">
        <CategoryPicker v-model="categoryId" :categories="categories" @picked="isPicked = true" />
        <v-text-field v-model="spentOn" v-bind="spentOnProps" type="date" label="Date" min="2000-01-01" max="2100-01-01" class="half-field" />
      </div>
      <CurrencyChips v-model="currency" :own="group.currency" :recent="[...(rates?.keys() ?? [])]" />
      <div v-if="isForeign" class="rate mt-4">
        <div class="d-flex align-start flex-wrap ga-2">
          <v-text-field
            v-model="rate" v-bind="rateProps" :label="`1 ${currency} in ${group.currency}`" placeholder="2.75" inputmode="decimal" autocomplete="off" hide-details="auto"
            class="rate-field" @update:model-value="isRateTyped = true" />
          <v-btn variant="tonal" color="primary" height="56" :prepend-icon="mdiCloudSearchOutline" :loading="lookUp.isPending.value" @click="lookUp.mutate()">Look up</v-btn>
        </div>
        <p role="status" class="small mt-2">
          <template v-if="lookUp.isError.value">No rate was found. Type the one you paid. </template>
          <template v-else-if="lookUp.data.value">The rate of {{ formatDate(lookUp.data.value.date) }}. Your bank may add a fee. </template>
          <template v-if="original && total !== null">{{ money(original.amount, currency) }} is <strong>{{ money(total) }}</strong> in this group.</template>
        </p>
      </div>
    </div>

    <v-alert
      v-if="scanned > 0 && draft.method !== 'itemised'" type="info" density="compact"
      :text="`${scanned} items were read from the bill. Choose “Items” under Split to say who had what.`" />
    <SplitEditor v-model="draft" :members="members" :total="total" :currency="group.currency" :result="result">
      <v-checkbox
        v-if="newUsualSplit !== undefined" v-model="isUsual" label="Use this split for new expenses too" color="primary" density="compact" hide-details class="ml-n2" />
    </SplitEditor>

    <div v-if="!expense" class="card pad">
      <h2 class="mb-3">Repeat</h2>
      <ChoiceChips v-model="repeat" label="Repeat" :items="REPEAT" />
      <p v-if="repeat !== 'never'" class="small muted mt-3">The app adds it again on each date, with the same split.</p>
    </div>

    <div class="card pad">
      <h2 class="mb-2">Receipt</h2>
      <img v-if="receiptImage" :src="receiptImage" alt="Receipt" class="receipt mb-3" />
      <div class="actions">
        <v-btn variant="tonal" color="primary" :prepend-icon="mdiCamera" @click="photoPicker?.open()">
          {{ newReceipt || receiptPath ? 'Change receipt photo' : 'Add receipt photo' }}
        </v-btn>
        <v-btn v-if="newReceipt && !expense" variant="tonal" color="primary" :prepend-icon="mdiLineScan" :loading="scan.isPending.value" @click="scan.mutate(newReceipt.file)">
          Read the bill
        </v-btn>
        <v-btn v-if="newReceipt || receiptPath" variant="text" @click="setReceipt()">Remove</v-btn>
      </div>
      <p role="status" class="small muted" :class="{ 'mt-3': scan.isPending.value || scanText }">{{ scan.isPending.value ? `Reading the bill on this device: ${scanPercent}%` : scanText }}</p>
      <PhotoPicker ref="photoPicker" label="Choose a receipt photo" @chosen="setReceipt" />
    </div>

    <v-alert v-if="error" type="error" :text="error">
      <template v-if="isConflict" #append><v-btn variant="tonal" @click="emit('reload')">Load the latest</v-btn></template>
    </v-alert>
    <div class="form-actions">
      <v-btn
        type="submit" color="primary" variant="flat" size="x-large" block :disabled="isOffline || (total !== null && !result.split)"
        :loading="save.isPending.value">
        {{ expense ? 'Save changes' : 'Save' }}
      </v-btn>
    </div>
  </form>
</template>

<style scoped>
.rate {
  padding: 16px;
  border-radius: 18px;
  background: rgb(var(--v-theme-soft));
}

:root .rate-field {
  flex: 1 1 150px;
}
</style>
