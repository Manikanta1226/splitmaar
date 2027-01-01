<script setup lang="ts">
import { mdiDelete, mdiFileQuestion } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { toMessage } from '@/api/errors'
import { createDueExpenses, deleteRecurring, fetchRecurring, updateRecurring } from '@/api/personal'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import PersonalForm, { type PersonalFormResult } from '@/components/PersonalForm.vue'
import { useCategories } from '@/composables/useCategories'
import { useGoBack } from '@/composables/useGoBack'
import { formatDate } from '@/domain/dates'
import { FREQUENCIES } from '@/labels'
import { useUiStore } from '@/stores/ui'

// Changes or deletes one recurring expense.
const props = defineProps<{ ruleId: string }>()
const LIST = '/personal?tab=recurring'
const goBack = useGoBack(() => LIST)
const ui = useUiStore()

const { categoriesQuery } = useCategories()
const rulesQuery = useQuery({ queryKey: ['personal', 'recurring'], queryFn: fetchRecurring, staleTime: 0 })
const rules = computed(() => (rulesQuery.isFetchedAfterMount.value ? rulesQuery.data.value : undefined))
const rule = computed(() => rules.value?.find(({ id }) => id === props.ruleId))
const failed = computed(() => [categoriesQuery, rulesQuery].find((query) => query.isError.value && !query.data.value))

const save = useMutation({
  mutationFn: async (details: PersonalFormResult) => {
    await updateRecurring(props.ruleId, details)
    // A later last date can make some due.
    await createDueExpenses()
  },
  onSuccess: () => {
    ui.showToast('Recurring expense saved')
    return goBack()
  },
})

const deleteOpen = ref(false)
async function remove() {
  await deleteRecurring(props.ruleId)
  ui.showToast('Recurring expense stopped')
  await goBack()
}
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Edit recurring expense" :parent="LIST">
      <v-btn v-if="rule" :icon="mdiDelete" variant="text" aria-label="Delete recurring expense" @click="deleteOpen = true" />
    </PageHeader>
    <template v-if="rule && categoriesQuery.data.value">
      <p class="muted mb-4">{{ FREQUENCIES[rule.frequency] }} from {{ formatDate(rule.startOn) }}. Changes count from the next date on.</p>
      <PersonalForm
        mode="rule" :initial="{ ...rule, spentOn: rule.startOn, repeat: rule.frequency }" :default-currency="rule.currency" :saving="save.isPending.value"
        :error="save.error.value ? toMessage(save.error.value) : ''" @submit="(result) => save.mutate(result)" />
      <ConfirmDialog
        v-model="deleteOpen" title="Stop this recurring expense?" text="Nothing more is added. Expenses that were already added stay." confirm-text="Stop"
        :action="remove" />
    </template>
    <EmptyState
      v-else-if="rules && !rule" :icon="mdiFileQuestion" title="Recurring expense not found" text="It was deleted."
      action-text="Go to my recurring expenses" :to="LIST" />
    <LoadError v-else-if="failed" title="The form did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else editing />
  </div>
</template>
