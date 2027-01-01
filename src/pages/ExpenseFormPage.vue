<script setup lang="ts">
import { mdiFileQuestion } from '@mdi/js'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchDefaultCategories, fetchExpense } from '@/api/expenses'
import EmptyState from '@/components/EmptyState.vue'
import ExpenseForm from '@/components/ExpenseForm.vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import { useGoBack } from '@/composables/useGoBack'
import { useGroup } from '@/composables/useGroup'
import { usePrefillStore } from '@/stores/prefill'
import { useUiStore } from '@/stores/ui'

// Adds an expense, or edits the one in the address. With ?copy= it starts from an earlier one.
const props = defineProps<{ groupId: string; expenseId?: string }>()
const route = useRoute()
const router = useRouter()
const sourceId = computed(() => props.expenseId ?? (typeof route.query.copy === 'string' && /^[0-9a-f-]{36}$/.test(route.query.copy) ? route.query.copy : undefined))
const parent = computed(() => `/groups/${props.groupId}${props.expenseId ? `/expenses/${props.expenseId}` : ''}`)
const goBack = useGoBack(() => parent.value)

const ui = useUiStore()
const prefill = props.expenseId ? undefined : usePrefillStore().take()
const { groupQuery, group, members, activeMembers, me, nameOf, refreshGroup } = useGroup(() => props.groupId)
const categoriesQuery = useQuery({ queryKey: ['default-categories'], queryFn: fetchDefaultCategories, staleTime: Infinity })
const expenseQuery = useQuery({
  queryKey: computed(() => ['group', props.groupId, 'expense', sourceId.value]),
  queryFn: () => fetchExpense(props.groupId, sourceId.value!),
  enabled: () => sourceId.value !== undefined,
  staleTime: 0,
})
// The form starts from what is saved now, not from an older copy on this device: someone may
// have joined since, and would be missing from the split.
const expense = computed(() => (expenseQuery.isFetchedAfterMount.value ? expenseQuery.data.value : undefined))
/** Nobody who left can be put on a new expense, so such a copy only takes over the name and the category. */
const copy = computed(() => {
  const row = props.expenseId ? undefined : expense.value
  const isPossible = row && [...row.split.payers, ...row.split.splits].every(({ memberId }) => activeMembers.value.some((member) => member.id === memberId))
  return isPossible ? row : undefined
})
const start = computed(() => prefill ?? (expense.value && !props.expenseId ? { description: expense.value.description, categoryId: expense.value.categoryId, amount: expense.value.split.total } : undefined))
const isGone = computed(() => group.value === null || expense.value === null)
const isReady = computed(() => groupQuery.isFetchedAfterMount.value && group.value && me.value && categoriesQuery.data.value && (!sourceId.value || expense.value))

const failed = computed(() => [groupQuery, categoriesQuery, expenseQuery].find((query) => query.isError.value && !query.data.value))

/** Everyone in the group, and people who left but are on this expense. */
const people = computed(() => {
  const ids = new Set(activeMembers.value.map((member) => member.id))
  if (props.expenseId) for (const row of [...(expense.value?.split.payers ?? []), ...(expense.value?.split.splits ?? [])]) ids.add(row.memberId)
  return [...ids].map((id) => {
    const member = members.value.find((row) => row.id === id)
    return { id, name: nameOf(id), fullName: member?.display_name ?? '?', avatar: member?.profiles?.avatar }
  })
})

const formNumber = ref(0)
async function loadLatest() {
  await expenseQuery.refetch()
  formNumber.value++
}
async function onSaved() {
  ui.showToast(props.expenseId ? 'Expense saved' : 'Expense added')
  await refreshGroup()
  // "Add again" started at the older expense. The new one is in the list.
  if (sourceId.value && !props.expenseId) await router.replace(parent.value)
  else await goBack()
}
</script>

<template>
  <div class="page narrow">
    <PageHeader :title="expenseId ? 'Edit expense' : 'Add expense'" :parent="parent" />
    <EmptyState
      v-if="isGone" :icon="mdiFileQuestion" title="Expense not found" text="It was deleted, or you are not in this group." action-text="Go to my groups"
      to="/groups" />
    <template v-else-if="isReady">
      <p v-if="!expenseId" class="muted mb-3">In {{ group!.name }}</p>
      <ExpenseForm
        :key="formNumber" :group="group!" :members="people" :my-id="me!.id" :categories="categoriesQuery.data.value!"
        :expense="expenseId ? expense! : undefined" :copy-of="copy" :prefill="start" @saved="onSaved" @reload="loadLatest" />
    </template>
    <LoadError v-else-if="failed" title="The form did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else :editing="Boolean(expenseId)" />
  </div>
</template>
