<script setup lang="ts">
import { mdiArrowDown } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import type { Group, Member } from '@/api/groups'
import { recordSettlement, type Settlement, type SettlementMethod } from '@/api/settlements'
import { isOffline } from '@/connection'
import type { Transfer } from '@/domain/balances'
import { localDate } from '@/domain/dates'
import { formatMoney, parseMoney, toMoneyInput } from '@/domain/money'
import { upiLink } from '@/domain/upi'
import { formSchema } from '@/formSchema'
import { SETTLEMENT_METHODS } from '@/labels'
import { clearPendingPayments, readPendingPayments, savePendingPayments } from '@/platform/upi'
import AmountField from './AmountField.vue'
import ChoiceChips from './ChoiceChips.vue'
import MemberAvatar from './MemberAvatar.vue'
import SheetCard from './SheetCard.vue'
import UpiPay from './UpiPay.vue'
import UpiSteps from './UpiSteps.vue'

// Lives inside a dialog, and starts fresh each time that opens.
const props = defineProps<{
  group: Group
  members: Member[]
  me: Member
  nameOf: (memberId: string) => string
  /** The suggested payment that was chosen, if any. */
  start?: Transfer
  openAmount: (fromMemberId: string, toMemberId: string) => bigint
}>()
const emit = defineEmits<{ recorded: []; cancel: [] }>()

const money = (amount: bigint) => formatMoney(amount, props.group.currency)
const inText = (memberId: string) => (memberId === props.me.id ? 'you' : props.nameOf(memberId))
const memberOf = (memberId: string) => props.members.find((member) => member.id === memberId)
const upiIdOf = (memberId: string) => memberOf(memberId)?.profiles?.upi_id

// The form -------------------------------------------------------------------

/** Set when the user went to their UPI app and has not told us yet whether the payment worked. */
const pending = readPendingPayments(props.me.id)?.[0]
const isAsking = ref(pending !== undefined)

// Made here and not by the server, so pressing Record again after a lost reply records one payment.
const id = pending?.id ?? crypto.randomUUID()

const someoneElse = props.members.find((member) => member.id !== props.me.id)?.id ?? props.me.id
const first = pending ?? props.start
const fromId = ref(first?.fromMemberId ?? props.me.id)
const toId = ref(first?.toMemberId ?? someoneElse)
const isInr = props.group.currency === 'INR'
const isPayer = computed(() => fromId.value === props.me.id)
const usualMethod = computed<SettlementMethod>(() => (isInr && isPayer.value && upiIdOf(toId.value) ? 'upi' : 'cash'))
const method = ref<SettlementMethod>(pending?.method ?? usualMethod.value)
const methods = SETTLEMENT_METHODS.filter((row) => isInr || row.value !== 'upi')
const people = computed(() => props.members.map((member) => ({ value: member.id, title: props.nameOf(member.id) })))

/** Choosing the same person on both sides means it was the other way around. */
function chooseFrom(memberId: string) {
  if (memberId === toId.value) toId.value = fromId.value
  fromId.value = memberId
}
function chooseTo(memberId: string) {
  if (memberId === fromId.value) fromId.value = toId.value
  toId.value = memberId
}

const { defineField, handleSubmit } = useForm({
  validationSchema: formSchema(
    z.object({
      amount: z.string().refine((text) => (parseMoney(text) ?? 0n) > 0n, 'Enter an amount like 250 or 250.50'),
      settledOn: z.string().refine((date) => date >= '2000-01-01' && date <= '2100-01-01', 'Choose a date'),
      note: z.string().trim().max(200, 'Use at most 200 characters'),
    }),
  ),
  initialValues: {
    amount: first ? toMoneyInput(first.amount) : '',
    settledOn: pending?.settledOn ?? localDate(),
    note: pending?.note ?? '',
  },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [amount, amountProps] = defineField('amount', fieldOptions)
const [settledOn, settledOnProps] = defineField('settledOn', fieldOptions)
const [note, noteProps] = defineField('note', fieldOptions)

const amountValue = computed(() => parseMoney(amount.value) ?? 0n)
const open = computed(() => props.openAmount(fromId.value, toId.value))
// Both follow the chosen people, until the user changes them.
watch(usualMethod, (now, before) => { if (method.value === before) method.value = now })
let filledIn = amount.value
watch([fromId, toId], () => {
  if (amount.value === filledIn) amount.value = filledIn = open.value > 0n ? toMoneyInput(open.value) : ''
})
const hint = computed(() => (amountValue.value > open.value ? `More than what is open between them (${money(open.value)}). Is it already recorded?` : ''))
const sides = computed(() => [
  { label: 'Who paid', id: fromId.value, choose: chooseFrom },
  { label: 'Who received it', id: toId.value, choose: chooseTo },
])
const payment = (): Settlement => ({
  id, fromMemberId: fromId.value, toMemberId: toId.value, amount: amountValue.value, method: method.value, settledOn: settledOn.value, note: note.value.trim(),
})

// Paying by UPI --------------------------------------------------------------

const payeeUpiId = computed(() => upiIdOf(toId.value))
/** Without this, nobody would know why there is no button to pay. */
const lacksUpiId = computed(() => isInr && isPayer.value && !payeeUpiId.value)
const link = computed(() => {
  if (!payeeUpiId.value || amountValue.value === 0n) return undefined
  const name = memberOf(toId.value)!.display_name
  return upiLink({ upiId: payeeUpiId.value, name, amount: amountValue.value, note: props.group.name })
})

/** Whether the user pays to the copied UPI ID, and not in an app that got the payment filled in. */
const isCopied = ref(true)
function onUpiStart(copied: boolean) {
  isCopied.value = copied
  savePendingPayments(props.me.id, [payment()])
  isAsking.value = true
}
function didNotPay() {
  clearPendingPayments(props.me.id)
  error.value = ''
  isAsking.value = false
}

// Recording ------------------------------------------------------------------

const error = ref('')
const record = useMutation({
  mutationFn: () => recordSettlement(props.group.id, payment()),
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    clearPendingPayments(props.me.id)
    emit('recorded')
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
const submit = handleSubmit(() => record.mutate())
</script>

<template>
  <UpiSteps
    v-if="isAsking" v-model:error="error" :copied="isCopied" :upi-id="payeeUpiId" :to="inText(toId)" :amount="money(amountValue)" :is-saving="record.isPending.value"
    @paid="record.mutate()" @not-paid="didNotPay" />

  <SheetCard v-else :title="isPayer ? `Pay ${inText(toId)}` : 'Record a payment'" form @submit="submit">
    <p class="muted small">Splitmaar does not move money. Record the payment once it has gone through.</p>
    <AmountField v-model="amount" :currency="group.currency" :error-messages="amountProps['error-messages']" :hint="hint" class="my-5" />

    <h3 class="mb-2">How</h3>
    <ChoiceChips v-model="method" label="How" :items="methods" />
    <section v-if="method === 'upi' || lacksUpiId" class="upi mt-4" aria-label="Pay by UPI">
      <UpiPay
        v-if="payeeUpiId" :key="payeeUpiId" :upi-id="payeeUpiId" :link="link" :to="inText(toId)" :amount="amountValue" :can-pay="isPayer"
        @start="onUpiStart" @error="error = $event" />
      <p v-else-if="toId === me.id">
        <RouterLink to="/profile">Add your UPI ID to your profile</RouterLink>, and people can pay you with a QR code.
      </p>
      <p v-else>{{ nameOf(toId) }} has no UPI ID in Splitmaar yet, so you cannot pay by UPI from here. They can add it in their profile. You can still record the payment.</p>
    </section>

    <h3 class="mt-6 mb-3">Who</h3>
    <template v-for="(side, index) in sides" :key="side.label">
      <v-icon v-if="index === 1" :icon="mdiArrowDown" class="d-block mx-auto my-1 muted" />
      <v-select :model-value="side.id" :items="people" :label="side.label" hide-details @update:model-value="side.choose">
        <template #prepend-inner><MemberAvatar :name="memberOf(side.id)?.display_name ?? '?'" :avatar="memberOf(side.id)?.profiles?.avatar" :size="32" class="mr-1" /></template>
      </v-select>
    </template>

    <div class="fields mt-6">
      <v-text-field v-model="settledOn" v-bind="settledOnProps" type="date" label="Date" min="2000-01-01" max="2100-01-01" class="half-field" />
      <v-text-field v-model="note" v-bind="noteProps" label="Note (optional)" autocomplete="off" class="half-field" />
    </div>
    <!-- Outside the part that scrolls, so it is always seen. -->
    <template v-if="error" #notice><v-alert type="error" :text="error" /></template>
    <template #actions>
      <v-btn variant="text" @click="emit('cancel')">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :disabled="isOffline" :loading="record.isPending.value">Record payment</v-btn>
    </template>
  </SheetCard>
</template>

<style scoped>
.upi {
  padding: 16px;
  border-radius: 18px;
  background: rgb(var(--v-theme-soft));
}

.upi a:not(.v-btn) {
  color: rgb(var(--v-theme-primary));
  font-weight: 650;
}
</style>
