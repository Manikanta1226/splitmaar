<script setup lang="ts">
import { mdiContentDuplicate, mdiDelete, mdiFileQuestion, mdiPencil, mdiRepeat, mdiRepeatOff } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { deleteExpense, fetchDefaultCategories, fetchExpense, receiptUrl } from '@/api/expenses'
import { toMessage } from '@/api/errors'
import { stopRepeating } from '@/api/repeats'
import CommentList from '@/components/CommentList.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ExpenseHistory from '@/components/ExpenseHistory.vue'
import HeroAmount from '@/components/HeroAmount.vue'
import HeroCard from '@/components/HeroCard.vue'
import IconTile from '@/components/IconTile.vue'
import LoadError from '@/components/LoadError.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import RepeatDialog from '@/components/RepeatDialog.vue'
import { useGoBack } from '@/composables/useGoBack'
import { useGroup } from '@/composables/useGroup'
import { useUndo } from '@/composables/useUndo'
import { isOffline } from '@/connection'
import { formatDate } from '@/domain/dates'
import { rateText } from '@/domain/exchange'
import { formatMoney, sum } from '@/domain/money'
import { categoryLook, FREQUENCIES, SPLIT_METHODS } from '@/labels'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ groupId: string; expenseId: string }>()
const goBack = useGoBack(() => `/groups/${props.groupId}`)
const ui = useUiStore()
const { offerUndo } = useUndo()
const { groupQuery, group, members, me, nameOf, refreshGroup } = useGroup(() => props.groupId)

const expenseQuery = useQuery({
  queryKey: computed(() => ['group', props.groupId, 'expense', props.expenseId]),
  queryFn: () => fetchExpense(props.groupId, props.expenseId),
  staleTime: 0,
})
const expense = expenseQuery.data
const { data: categories } = useQuery({ queryKey: ['default-categories'], queryFn: fetchDefaultCategories, staleTime: Infinity })
const { data: receipt } = useQuery({
  queryKey: computed(() => ['receipt', expense.value?.receiptPath]),
  queryFn: () => receiptUrl(expense.value!.receiptPath!),
  enabled: () => Boolean(expense.value?.receiptPath),
})

const category = computed(() => categories.value?.find(({ id }) => id === expense.value?.categoryId))
const memberOf = (memberId: string) => members.value.find((member) => member.id === memberId)
/** The two lists of people: who paid, and who had what part. */
const parts = computed(() => [
  { title: 'Paid by', rows: expense.value!.split.payers },
  { title: SPLIT_METHODS.find((method) => method.value === expense.value!.split.method)?.done, rows: expense.value!.split.splits },
])

const failed = computed(() => [groupQuery, expenseQuery].find((query) => query.isError.value && !query.data.value))
const money = (amount: bigint) => formatMoney(amount, group.value!.currency)
const extra = computed(() => {
  const { split } = expense.value!
  return split.total - sum(split.items.map((item) => item.amount))
})

const repeatOpen = ref(false)
const stop = useMutation({
  mutationFn: () => stopRepeating(props.expenseId),
  onSuccess: () => {
    ui.showToast('It no longer repeats')
    return refreshGroup()
  },
  onError: (cause) => ui.showToast(toMessage(cause)),
})

const deleteOpen = ref(false)
const alsoStop = ref(false)
async function remove() {
  try {
    if (expense.value!.repeat && alsoStop.value) await stopRepeating(props.expenseId)
    await deleteExpense(props.expenseId, expense.value!.version)
  } catch (cause) {
    // Shows what the other person changed behind the message.
    void expenseQuery.refetch()
    throw cause
  }
  offerUndo('expense', props.expenseId, props.groupId)
  await goBack()
}
</script>

<template>
  <div class="page">
    <template v-if="group && me && expense">
      <PageHeader :title="expense.description" :parent="`/groups/${groupId}`">
        <template v-if="!group.archived_at">
          <v-btn :icon="mdiPencil" variant="text" aria-label="Edit expense" :to="`/groups/${groupId}/expenses/${expenseId}/edit`" />
          <v-btn :icon="mdiDelete" variant="text" aria-label="Delete expense" @click="deleteOpen = true" />
        </template>
      </PageHeader>

      <div class="columns">
        <div class="stack">
          <HeroCard>
            <div class="d-flex align-center ga-4">
              <IconTile :icon="categoryLook(category?.icon).icon" :color="categoryLook(category?.icon).color" :size="56" />
              <div class="total">
                <HeroAmount :text="money(expense.split.total)" />
                <p class="muted">{{ category?.name }} · {{ formatDate(expense.spentOn) }}</p>
              </div>
            </div>
            <p v-if="expense.original" class="mt-4">
              Paid {{ formatMoney(expense.original.amount, expense.original.currency) }}, at {{ rateText(expense.original.rate) }} {{ group.currency }} for 1 {{ expense.original.currency }}
            </p>
            <p v-if="expense.repeat" class="mt-4 d-flex align-center ga-2">
              <v-icon :icon="mdiRepeat" size="20" /> {{ FREQUENCIES[expense.repeat.frequency] }}, next on {{ formatDate(expense.repeat.nextOn) }}
            </p>
            <p class="small muted mt-4">Added by {{ nameOf(expense.createdBy) }}</p>
            <div v-if="!group.archived_at" class="actions mt-4">
              <v-btn variant="tonal" :prepend-icon="mdiContentDuplicate" :to="`/groups/${groupId}/expenses/new?copy=${expenseId}`">Add again</v-btn>
              <v-btn v-if="expense.repeat" variant="tonal" :prepend-icon="mdiRepeatOff" :disabled="isOffline" :loading="stop.isPending.value" @click="stop.mutate()">Stop repeating</v-btn>
              <v-btn v-else variant="tonal" :prepend-icon="mdiRepeat" @click="repeatOpen = true">Repeat</v-btn>
            </div>
          </HeroCard>

          <section v-for="part in parts" :key="part.title" class="card pad">
            <h2 class="mb-2">{{ part.title }}</h2>
            <div v-for="row in part.rows" :key="row.memberId" class="row">
              <MemberAvatar :name="memberOf(row.memberId)?.display_name ?? '?'" :avatar="memberOf(row.memberId)?.profiles?.avatar" :size="36" />
              <span class="name">{{ nameOf(row.memberId) }}</span><strong class="money">{{ money(row.amount) }}</strong>
            </div>
          </section>
        </div>

        <div class="stack">
          <section v-if="expense.split.items.length > 0" class="card pad">
            <h2 class="mb-2">Items</h2>
            <div v-for="(item, index) in expense.split.items" :key="index" class="row">
              <span class="name">{{ item.name }}<span class="d-block small muted">{{ item.memberIds.map(nameOf).join(', ') }}</span></span>
              <span class="money">{{ money(item.amount) }}</span>
            </div>
            <div v-if="extra > 0n" class="row"><span class="name">Tax, tip and other charges</span><span class="money">{{ money(extra) }}</span></div>
          </section>

          <section v-if="expense.receiptPath" class="card pad">
            <h2 class="mb-3">Receipt</h2>
            <a v-if="receipt" :href="receipt" target="_blank" rel="noopener"><img :src="receipt" alt="Receipt, open in full size" class="receipt" /></a>
            <p v-else class="muted">The photo is not loaded yet.</p>
          </section>

          <CommentList
            :group-id="groupId" :expense-id="expenseId" :members="members" :my-id="me.id" :readonly="Boolean(group.archived_at)" :name-of="nameOf" />
          <ExpenseHistory :group="group" :me="me" :expense-id="expenseId" :name-of="nameOf" />
        </div>
      </div>
      <ConfirmDialog
        v-model="deleteOpen" :title="`Delete “${expense.description}”?`" confirm-text="Delete" :action="remove"
        text="It no longer counts in anyone's balance. The activity feed shows that you deleted it.">
        <v-checkbox v-if="expense.repeat" v-model="alsoStop" label="Stop repeating it too" color="primary" hide-details class="ml-n2 mt-2" />
      </ConfirmDialog>
      <RepeatDialog v-model="repeatOpen" :expense-id="expenseId" :description="expense.description" @saved="refreshGroup" />
    </template>

    <EmptyState
      v-else-if="group === null || expense === null" :icon="mdiFileQuestion" title="Expense not found"
      text="It was deleted, or you are not in this group." action-text="Go to my groups" to="/groups" />
    <LoadError v-else-if="failed" title="The expense did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else hero />
  </div>
</template>

<style scoped>
.total {
  flex: 1;
  min-width: 0;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  padding: 4px 0;
}

.name {
  flex: 1;
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
</style>
