<script setup lang="ts">
import { mdiPlus, mdiRepeat } from '@mdi/js'
import { useQuery } from '@tanstack/vue-query'
import { fetchRecurring, type RecurringExpense } from '@/api/personal'
import { useCategories } from '@/composables/useCategories'
import { formatDate } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { FREQUENCIES } from '@/labels'
import EmptyState from './EmptyState.vue'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'
import LoadError from './LoadError.vue'
import PageLoading from './PageLoading.vue'

const { data: rules, error, isPending, refetch } = useQuery({ queryKey: ['personal', 'recurring'], queryFn: fetchRecurring, staleTime: 0 })
const { nameOfCategory, lookOfCategory } = useCategories()

const nextText = ({ nextOn, endOn }: RecurringExpense) =>
  endOn && nextOn > endOn ? `Ended on ${formatDate(endOn)}` : `Next on ${formatDate(nextOn)}`
</script>

<template>
  <PageLoading v-if="isPending" :rows="3" />
  <LoadError v-else-if="!rules" title="The recurring expenses did not load" :error="error" @retry="refetch()" />
  <EmptyState
    v-else-if="rules.length === 0" class="card" :icon="mdiRepeat" title="Nothing repeats yet"
    text="Rent, a subscription, the milk: the app adds it for you every week or month." action-text="Add recurring expense" to="/personal/new?repeat=monthly" />
  <template v-else>
    <div class="d-flex justify-end mb-3">
      <v-btn color="primary" variant="flat" :prepend-icon="mdiPlus" to="/personal/new?repeat=monthly">Add recurring expense</v-btn>
    </div>
    <ul class="card rows">
      <li v-for="rule in rules" :key="rule.id">
        <ListRow :title="rule.description || nameOfCategory(rule.categoryId)" :to="`/personal/recurring/${rule.id}`">
          <template #start><IconTile :icon="lookOfCategory(rule.categoryId).icon" :color="lookOfCategory(rule.categoryId).color" /></template>
          {{ FREQUENCIES[rule.frequency] }} · {{ nextText(rule) }}
          <template #end><strong class="money">{{ formatMoney(rule.amount, rule.currency) }}</strong></template>
        </ListRow>
      </li>
    </ul>
  </template>
</template>
