<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { toMessage } from '@/api/errors'
import { recordSettlements, type SettlementMethod } from '@/api/settlements'
import { isOffline } from '@/connection'
import { localDate } from '@/domain/dates'
import { openGroupsIn, type Friend } from '@/domain/friends'
import { formatMoney, sum } from '@/domain/money'
import { upiLink } from '@/domain/upi'
import { SETTLEMENT_METHODS } from '@/labels'
import { clearPendingPayments, readPendingPayments, savePendingPayments, type PendingPayment } from '@/platform/upi'
import ChoiceChips from './ChoiceChips.vue'
import SheetCard from './SheetCard.vue'
import UpiPay from './UpiPay.vue'

// One payment to or from a friend that settles every group at once. Lives inside a dialog, and starts fresh each time.
const props = defineProps<{ friend: Friend; currency: string }>()
const emit = defineEmits<{ recorded: []; cancel: [] }>()

type Payment = PendingPayment & { groupId: string }
/** Set when the user went to a UPI app and has not told us yet whether the payment worked. */
const pending = readPendingPayments(props.friend.key) as Payment[] | undefined
const isAsking = ref(pending !== undefined)

// Kept as it was when this opened: the ids too, so that trying again after a lost reply records nothing twice.
const groups = openGroupsIn(props.friend, props.currency)
const start: Payment[] = groups.map(({ groupId, myId, friendId, amount }) => ({
  id: crypto.randomUUID(), groupId, amount: amount < 0n ? -amount : amount, settledOn: localDate(), note: '', method: 'cash',
  ...(amount < 0n ? { fromMemberId: myId, toMemberId: friendId } : { fromMemberId: friendId, toMemberId: myId }),
}))
const payments = pending ?? start
const nameOfGroup = (groupId: string) => props.friend.groups.find((group) => group.groupId === groupId)?.groupName ?? ''

/** Above zero: the friend pays the user. */
const myIds = new Set(props.friend.groups.map((group) => group.myId))
const signed = (payment: Payment) => (myIds.has(payment.toMemberId) ? payment.amount : -payment.amount)
const total = sum(payments.map(signed))
const iPay = total < 0n
const money = (amount: bigint) => formatMoney(amount < 0n ? -amount : amount, props.currency)

const isInr = props.currency === 'INR'
const canUseUpi = isInr && iPay && Boolean(props.friend.upiId)
const method = ref<SettlementMethod>(pending?.[0]?.method ?? (canUseUpi ? 'upi' : 'cash'))
const methods = SETTLEMENT_METHODS.filter((row) => isInr || row.value !== 'upi')
const link = canUseUpi ? upiLink({ upiId: props.friend.upiId!, name: props.friend.name, amount: -total, note: 'Splitmaar' }) : undefined
const title = computed(() => (total === 0n ? `Even out with ${props.friend.name}` : iPay ? `Pay ${props.friend.name}` : `${props.friend.name} paid you`))

const withMethod = () => payments.map((payment) => ({ ...payment, method: method.value }))
function onUpiAppOpened() {
  savePendingPayments(props.friend.key, withMethod())
  isAsking.value = true
}
const error = ref('')
function didNotPay() {
  clearPendingPayments(props.friend.key)
  // They could be from another day by now.
  if (pending) return emit('cancel')
  error.value = ''
  isAsking.value = false
}

const record = useMutation({
  mutationFn: () => recordSettlements(withMethod()),
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    clearPendingPayments(props.friend.key)
    emit('recorded')
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
</script>

<template>
  <SheetCard v-if="isAsking" title="Did the payment go through?">
    <p>{{ money(total) }} to {{ friend.name }} by UPI. Splitmaar cannot see your payment, so check it in your UPI app first.</p>
    <template v-if="error" #notice><v-alert type="error" :text="error" /></template>
    <template #actions>
      <v-btn variant="text" :disabled="record.isPending.value" @click="didNotPay">No</v-btn>
      <v-btn color="primary" variant="flat" :loading="record.isPending.value" @click="record.mutate()">Yes, record it</v-btn>
    </template>
  </SheetCard>

  <SheetCard v-else :title="title">
    <p class="muted small">Splitmaar does not move money. Record the payment once it has gone through.</p>
    <p class="total money">{{ money(total) }}</p>
    <ul v-if="payments.length > 1 || total === 0n" class="groups mb-5">
      <li v-for="payment in payments" :key="payment.id">
        <span class="name">{{ nameOfGroup(payment.groupId) }}<span class="d-block small muted">{{ signed(payment) > 0n ? `${friend.name} owes you` : 'You owe' }}</span></span>
        <strong class="money">{{ money(payment.amount) }}</strong>
      </li>
    </ul>

    <template v-if="total !== 0n">
      <h3 class="mb-2">How</h3>
      <ChoiceChips v-model="method" label="How" :items="methods" />
      <section v-if="method === 'upi' && iPay" class="upi mt-4" aria-label="Pay by UPI">
        <UpiPay v-if="friend.upiId" :upi-id="friend.upiId" :link="link" :to="friend.name" :amount="money(total)" can-pay @opened="onUpiAppOpened" @error="error = $event" />
        <p v-else>{{ friend.name }} has no UPI ID in Splitmaar, so there is no link or QR code. You can still record the payment.</p>
      </section>
    </template>
    <p class="small muted mt-4">
      {{ total === 0n ? 'What you owe each other in these groups cancels out, so no money has to move.' : 'For a part of it, open the group and record a payment there.' }}
    </p>
    <template v-if="error" #notice><v-alert type="error" :text="error" /></template>
    <template #actions>
      <v-btn variant="text" @click="emit('cancel')">Cancel</v-btn>
      <v-btn color="primary" variant="flat" :disabled="isOffline" :loading="record.isPending.value" @click="record.mutate()">
        {{ total === 0n ? 'Settle all' : 'Record payment' }}
      </v-btn>
    </template>
  </SheetCard>
</template>

<style scoped>
.total {
  margin: 12px 0 16px;
  text-align: center;
  font-size: 2.25rem;
  line-height: 1.2;
  font-weight: 750;
  font-stretch: 116%;
}

.groups {
  list-style: none;
  padding: 0;
}

.groups li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
}

.groups li + li {
  border-top: 1px solid var(--line);
}

.name {
  flex: 1;
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.upi {
  padding: 16px;
  border-radius: 18px;
  background: rgb(var(--v-theme-soft));
}
</style>
