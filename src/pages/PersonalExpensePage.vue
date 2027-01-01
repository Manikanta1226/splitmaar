<script setup lang="ts">
import { mdiDelete, mdiFileQuestion } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { toMessage } from '@/api/errors'
import { deleteExpense } from '@/api/expenses'
import { addRecurring, fetchPersonalExpense, savePersonalExpense } from '@/api/personal'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import PersonalForm, { type PersonalFormResult } from '@/components/PersonalForm.vue'
import { useCategories } from '@/composables/useCategories'
import { useGoBack } from '@/composables/useGoBack'
import { useProfile } from '@/composables/useProfile'
import { useUndo } from '@/composables/useUndo'
import type { CurrencyCode } from '@/api/profile'
import { CURRENCIES } from '@/labels'
import { usePrefillStore } from '@/stores/prefill'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Adds a personal expense, or changes the one in the address.
const props = defineProps<{ expenseId?: string }>()
const goBack = useGoBack(() => '/personal')
const route = useRoute()
const session = useSessionStore()
const ui = useUiStore()
const { offerUndo } = useUndo()

/** What a typed line, a message or a scanned bill already said. */
const start = (() => {
  const prefill = props.expenseId ? undefined : usePrefillStore().take()
  return {
    amount: prefill?.amount ?? undefined,
    currency: CURRENCIES.find((code): code is CurrencyCode => code === prefill?.currency),
    description: prefill?.description,
    spentOn: prefill?.spentOn,
    paymentMethod: prefill?.method ?? null,
    repeat: route.query.repeat === 'monthly' ? ('monthly' as const) : ('never' as const),
  }
})()

const { profileQuery, profile } = useProfile()
const { categoriesQuery } = useCategories()
const expenseQuery = useQuery({
  queryKey: computed(() => ['personal', 'expense', props.expenseId]),
  queryFn: () => fetchPersonalExpense(session.userId!, props.expenseId!),
  enabled: () => props.expenseId !== undefined && session.isSignedIn,
  staleTime: 0,
})
// An edit starts from what is saved now, not from an older copy on this device.
const expense = computed(() => (expenseQuery.isFetchedAfterMount.value ? expenseQuery.data.value : undefined))
const isReady = computed(() => profile.value && categoriesQuery.data.value && (!props.expenseId || expense.value))
const failed = computed(() => [profileQuery, categoriesQuery, expenseQuery].find((query) => query.isError.value && !query.data.value))

// Made here and not by the server, so pressing Save again after a lost reply adds nothing twice.
const id = props.expenseId ?? crypto.randomUUID()

const error = ref('')
const isConflict = ref(false)
const save = useMutation({
  mutationFn: async ({ result, version }: { result: PersonalFormResult; version?: number }) => {
    const { repeat, spentOn, endOn, ...details } = result
    if (repeat === 'never') await savePersonalExpense(id, version, { ...details, spentOn })
    else await addRecurring(id, session.userId!, { ...details, frequency: repeat, startOn: spentOn, endOn })
  },
  onMutate: () => {
    error.value = ''
    isConflict.value = false
  },
  onSuccess: () => {
    ui.showToast(props.expenseId ? 'Expense saved' : 'Expense added')
    return goBack()
  },
  onError: (cause) => {
    error.value = toMessage(cause)
    isConflict.value = (cause as { code?: string }).code === 'SK001'
  },
})

const formNumber = ref(0)
async function loadLatest() {
  await expenseQuery.refetch()
  error.value = ''
  isConflict.value = false
  formNumber.value++
}

const deleteOpen = ref(false)
async function remove() {
  try {
    await deleteExpense(id, expense.value!.version)
  } catch (cause) {
    // Shows the newer version behind the message.
    if ((cause as { code?: string }).code === 'SK001') await loadLatest()
    throw cause
  }
  offerUndo('expense', id)
  await goBack()
}
</script>

<template>
  <div class="page narrow">
    <PageHeader :title="expenseId ? 'Edit personal expense' : 'Add personal expense'" parent="/personal">
      <v-btn v-if="expense" :icon="mdiDelete" variant="text" aria-label="Delete expense" @click="deleteOpen = true" />
    </PageHeader>
    <EmptyState
      v-if="expense === null" :icon="mdiFileQuestion" title="Expense not found" text="It was deleted, or it belongs to someone else."
      action-text="Go to my expenses" to="/personal" />
    <PersonalForm
      v-else-if="isReady" :key="formNumber" :mode="expenseId ? 'edit' : 'new'"
      :initial="expense ?? start" :default-currency="profile!.default_currency"
      :saving="save.isPending.value" :error="error" :is-conflict="isConflict" @submit="(result, version) => save.mutate({ result, version })"
      @reload="loadLatest" />
    <LoadError v-else-if="failed" title="The form did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else :editing="Boolean(expenseId)" />
    <ConfirmDialog v-model="deleteOpen" title="Delete this expense?" text="It no longer counts in your totals and budgets." confirm-text="Delete" :action="remove" />
  </div>
</template>
