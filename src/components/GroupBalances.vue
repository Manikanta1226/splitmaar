<script setup lang="ts">
import { mdiArrowRight, mdiCashPlus, mdiCheckDecagram, mdiDelete, mdiShareVariant } from '@mdi/js'
import { useInfiniteQuery, useMutation } from '@tanstack/vue-query'
import { computed, ref, shallowRef, watch } from 'vue'
import { toMessage } from '@/api/errors'
import { PAGE_SIZE } from '@/api/expenses'
import { updateGroup, type Group, type Member } from '@/api/groups'
import { deleteSettlement, fetchSettlementPage, type Settlement, type SettlementCursor } from '@/api/settlements'
import { useBalances } from '@/composables/useBalances'
import { useUndo } from '@/composables/useUndo'
import type { Transfer } from '@/domain/balances'
import { formatDate } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { summaryText } from '@/domain/summaryText'
import { balanceColor, myBalanceText, SETTLEMENT_METHODS } from '@/labels'
import { canShare, share } from '@/platform/share'
import { useUiStore } from '@/stores/ui'
import AppDialog from './AppDialog.vue'
import AskDialog from './AskDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import ListRow from './ListRow.vue'
import LoadError from './LoadError.vue'
import MemberAvatar from './MemberAvatar.vue'
import NextPayerCard from './NextPayerCard.vue'
import PageLoading from './PageLoading.vue'
import SettleForm from './SettleForm.vue'
import ShowMore from './ShowMore.vue'

const props = defineProps<{ group: Group; me: Member; nameOf: (memberId: string) => string; settleStart?: Transfer }>()
const settleOpen = defineModel<boolean>('settleOpen', { required: true })
const emit = defineEmits<{ changed: []; settle: [start?: Transfer] }>()

const ui = useUiStore()
const { offerUndo } = useUndo()
const { balances, payments, error, retry } = useBalances(() => props.group)

const isReadOnly = computed(() => Boolean(props.group.archived_at))
const money = (amount: bigint) => formatMoney(amount, props.group.currency)
/** For the middle of a sentence. */
const inText = (memberId: string) => (memberId === props.me.id ? 'you' : props.nameOf(memberId))
const isMine = (row: Transfer) => row.fromMemberId === props.me.id || row.toMemberId === props.me.id
const memberOf = (memberId: string) => props.group.group_members.find((member) => member.id === memberId)

const activeMembers = computed(() => props.group.group_members.filter((member) => !member.left_at))
const sortedPayments = computed(() => [...(payments.value ?? [])].sort((a, b) => Number(isMine(b)) - Number(isMine(a))))

function balanceText(memberId: string): string {
  const balance = balances.value?.get(memberId) ?? 0n
  if (balance === 0n) return 'Settled up'
  if (memberId === props.me.id) return myBalanceText(balance, props.group.currency)
  return balance < 0n ? `Owes ${money(-balance)}` : `Is owed ${money(balance)}`
}

const actionError = ref('')
const onError = (cause: unknown) => (actionError.value = toMessage(cause))

const simplify = useMutation({
  mutationFn: (simplifyDebts: boolean) => updateGroup(props.group.id, { simplifyDebts }),
  onMutate: () => (actionError.value = ''),
  onSuccess: () => emit('changed'),
  onError,
})

// Settling up ----------------------------------------------------------------

/** What is still open from one person to another, to notice a payment that is recorded twice. */
function openAmount(fromMemberId: string, toMemberId: string): bigint {
  const suggested = payments.value?.find((row) => row.fromMemberId === fromMemberId && row.toMemberId === toMemberId)?.amount ?? 0n
  const owes = -(balances.value?.get(fromMemberId) ?? 0n)
  const isOwed = balances.value?.get(toMemberId) ?? 0n
  const most = owes < isOwed ? owes : isOwed
  return most > suggested ? most : suggested
}

// Everyone is even, and it is this payment that did it.
let hasJustPaid = false
watch(balances, (now) => {
  if (!hasJustPaid || !now) return
  hasJustPaid = false
  if ([...now.values()].every((balance) => balance === 0n)) ui.celebrate()
})

const asking = shallowRef<Transfer>()
const askOpen = ref(false)
function ask(payment: Transfer) {
  asking.value = payment
  askOpen.value = true
}

function onRecorded() {
  hasJustPaid = true
  settleOpen.value = false
  ui.showToast('Payment recorded')
  emit('changed')
}

async function shareSummary() {
  const text = summaryText({
    groupName: props.group.name,
    currency: props.group.currency,
    payments: payments.value ?? [],
    nameOf: (id) => memberOf(id)?.display_name ?? 'Someone',
  })
  actionError.value = ''
  try {
    if (canShare) return await share({ title: props.group.name, text })
    await navigator.clipboard.writeText(text)
    ui.showToast('Summary copied. Paste it in your group chat.')
  } catch (cause) {
    onError(cause)
  }
}

// Recorded payments ----------------------------------------------------------

const history = useInfiniteQuery({
  queryKey: computed(() => ['group', props.group.id, 'settlements']),
  queryFn: ({ pageParam }) => fetchSettlementPage(props.group.id, pageParam),
  initialPageParam: undefined as SettlementCursor | undefined,
  getNextPageParam: (page) => {
    const last = page.at(-1)
    return page.length === PAGE_SIZE && last ? { settledOn: last.settledOn, createdAt: last.createdAt } : undefined
  },
  staleTime: 0,
})
const recorded = computed(() => history.data.value?.pages.flat() ?? [])
const detailsOf = ({ method, settledOn, note }: Settlement) =>
  [SETTLEMENT_METHODS.find((row) => row.value === method)?.title, formatDate(settledOn), note].filter(Boolean).join(' · ')

const deleteOpen = ref(false)
const deleting = shallowRef<Settlement>()
function askToDelete(payment: Settlement) {
  deleting.value = payment
  deleteOpen.value = true
}
async function remove() {
  const { id } = deleting.value!
  await deleteSettlement(id)
  offerUndo('settlement', id, props.group.id)
  emit('changed')
}
</script>

<template>
  <LoadError v-if="error && !payments" title="The balances did not load" :error="error" @retry="retry" />
  <PageLoading v-else-if="!balances || !payments" />
  <div v-else class="stack">
    <v-alert v-if="actionError" type="error" closable :text="actionError" @click:close="actionError = ''" />

    <section class="card pad" aria-labelledby="settle-title">
      <h2 id="settle-title" class="mb-2">To settle up</h2>
      <ul v-if="sortedPayments.length > 0" class="payments">
        <li v-for="payment in sortedPayments" :key="`${payment.fromMemberId} ${payment.toMemberId}`" class="payment">
          <span class="faces" aria-hidden="true">
            <MemberAvatar :name="memberOf(payment.fromMemberId)?.display_name ?? '?'" :avatar="memberOf(payment.fromMemberId)?.profiles?.avatar" :size="32" />
            <v-icon :icon="mdiArrowRight" size="16" class="muted" />
            <MemberAvatar :name="memberOf(payment.toMemberId)?.display_name ?? '?'" :avatar="memberOf(payment.toMemberId)?.profiles?.avatar" :size="32" />
          </span>
          <span class="what">
            <span class="d-block">{{ nameOf(payment.fromMemberId) }} {{ payment.fromMemberId === me.id ? 'pay' : 'pays' }} {{ inText(payment.toMemberId) }}</span>
            <strong class="money">{{ money(payment.amount) }}</strong>
          </span>
          <span v-if="!isReadOnly" class="actions ml-auto">
            <v-btn
              v-if="payment.toMemberId === me.id" variant="tonal" color="primary"
              :aria-label="`Ask ${nameOf(payment.fromMemberId)} for ${money(payment.amount)}`" @click="ask(payment)">
              Ask
            </v-btn>
            <v-btn
              :variant="isMine(payment) ? 'flat' : 'tonal'" color="primary"
              :aria-label="`${isMine(payment) ? 'Settle up' : 'Record'}: ${nameOf(payment.fromMemberId)} to ${inText(payment.toMemberId)}, ${money(payment.amount)}`"
              @click="emit('settle', payment)">
              {{ isMine(payment) ? 'Settle up' : 'Record' }}
            </v-btn>
          </span>
        </li>
      </ul>
      <p v-else class="d-flex align-center ga-2 py-2"><v-icon :icon="mdiCheckDecagram" color="success" /> Everyone is settled up.</p>

      <v-switch
        :model-value="group.simplify_debts" label="Simplify debts" persistent-hint class="simplify"
        :hint="group.simplify_debts ? 'As few payments as possible. You may pay someone who never paid for you.' : 'You pay the people who paid for you.'"
        :disabled="isReadOnly || simplify.isPending.value" @update:model-value="simplify.mutate(Boolean($event))" />
      <div class="actions mt-4">
        <v-btn v-if="!isReadOnly && activeMembers.length > 1" color="primary" variant="tonal" :prepend-icon="mdiCashPlus" @click="emit('settle')">Record a payment</v-btn>
        <v-btn color="primary" variant="tonal" :prepend-icon="mdiShareVariant" @click="shareSummary">{{ canShare ? 'Share summary' : 'Copy summary' }}</v-btn>
      </div>
    </section>

    <section>
      <h2 class="section-title mt-0">Balances</h2>
      <ul class="card rows">
        <li v-for="member in activeMembers" :key="member.id">
          <ListRow :title="nameOf(member.id)" :to="member.id === me.id ? undefined : `/friends/${member.user_id ?? member.id}`" :data-testid="`balance-${nameOf(member.id)}`">
            <template #start><MemberAvatar :name="member.display_name" :avatar="member.profiles?.avatar" /></template>
            <template #end><strong :class="balanceColor(balances.get(member.id) ?? 0n) || 'muted'">{{ balanceText(member.id) }}</strong></template>
          </ListRow>
        </li>
      </ul>
    </section>

    <NextPayerCard v-if="!isReadOnly && activeMembers.length > 1" :members="activeMembers" :balances="balances" :name-of="nameOf" :me="me" />

    <LoadError v-if="history.isError.value && !history.data.value" title="The recorded payments did not load" :error="history.error.value" @retry="history.refetch()" />
    <section v-else-if="recorded.length > 0">
      <h2 class="section-title mt-0">Recorded payments</h2>
      <ul class="card rows">
        <li v-for="payment in recorded" :key="payment.id">
          <ListRow :title="`${nameOf(payment.fromMemberId)} paid ${inText(payment.toMemberId)} ${money(payment.amount)}`">
            <template #start>
              <MemberAvatar :name="memberOf(payment.fromMemberId)?.display_name ?? '?'" :avatar="memberOf(payment.fromMemberId)?.profiles?.avatar" />
            </template>
            {{ detailsOf(payment) }}
            <template v-if="!isReadOnly" #end>
              <v-btn
                :icon="mdiDelete" variant="text"
                :aria-label="`Delete payment of ${money(payment.amount)} from ${nameOf(payment.fromMemberId)} to ${inText(payment.toMemberId)}`"
                @click="askToDelete(payment)" />
            </template>
          </ListRow>
        </li>
      </ul>
    </section>
    <ShowMore v-if="history.hasNextPage.value" :loading="history.isFetching.value" @click="history.fetchNextPage()" />

    <AppDialog v-if="!isReadOnly" v-model="settleOpen" persistent>
      <SettleForm
        :group="group" :members="activeMembers" :me="me" :name-of="nameOf" :start="settleStart" :open-amount="openAmount"
        @recorded="onRecorded" @cancel="settleOpen = false" />
    </AppDialog>
    <AskDialog
      v-if="asking" v-model="askOpen" :name="memberOf(asking.fromMemberId)?.display_name ?? ''" :amount="asking.amount" :currency="group.currency"
      :group-name="group.name" :member-id="memberOf(asking.fromMemberId)?.user_id ? asking.fromMemberId : undefined" />
    <ConfirmDialog
      v-model="deleteOpen" title="Delete this payment?" confirm-text="Delete" :action="remove"
      :text="deleting ? `${nameOf(deleting.fromMemberId)} paid ${inText(deleting.toMemberId)} ${money(deleting.amount)}. Without it, that money is owed again. No money is moved.` : ''" />
  </div>
</template>

<style scoped>
.payments {
  list-style: none;
  padding: 0;
}

.payment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 0;
}

.payment + .payment {
  border-top: 1px solid var(--line);
}

.faces {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.what {
  flex: 1 1 96px;
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.simplify {
  margin-top: 8px;
}
</style>
