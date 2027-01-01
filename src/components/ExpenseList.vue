<script setup lang="ts">
import { mdiAccountPlus, mdiMagnify, mdiReceiptText, mdiRepeat } from '@mdi/js'
import { useInfiniteQuery, useQuery } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchDefaultCategories, fetchExpensePage, PAGE_SIZE, type ExpenseCursor, type ExpenseListItem } from '@/api/expenses'
import type { Group, Member } from '@/api/groups'
import { formatDay, groupByDay } from '@/domain/dates'
import { formatMoney, sum } from '@/domain/money'
import { categoryLook } from '@/labels'
import EmptyState from './EmptyState.vue'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'
import LoadError from './LoadError.vue'
import PageLoading from './PageLoading.vue'
import ShowMore from './ShowMore.vue'

const props = defineProps<{ group: Group; me: Member; memberCount: number; nameOf: (memberId: string) => string }>()
defineEmits<{ invite: [] }>()

const { data: categories } = useQuery({ queryKey: ['default-categories'], queryFn: fetchDefaultCategories, staleTime: Infinity })
const lookOf = (categoryId: string) => categoryLook(categories.value?.find((category) => category.id === categoryId)?.icon)

// What is searched for is kept in the address, so going back from an expense returns to the same list.
const route = useRoute()
const router = useRouter()
const textIn = (name: string) => (typeof route.query[name] === 'string' ? route.query[name] : '')
const text = ref<string | null>(textIn('q'))
let timer: ReturnType<typeof setTimeout> | undefined
watch(text, (value) => {
  clearTimeout(timer)
  timer = setTimeout(() => void router.replace({ query: { ...route.query, q: value || undefined } }), 300)
})
watch(() => route.query.q, () => { if (textIn('q') !== (text.value ?? '')) text.value = textIn('q') })
onBeforeUnmount(() => clearTimeout(timer))
const category = computed(() => categories.value?.find(({ id }) => id === route.query.category))
const filters = computed(() => ({ text: textIn('q').trim() || undefined, categoryId: category.value?.id }))
const isFiltered = computed(() => Boolean(filters.value.text ?? filters.value.categoryId))
const clear = () => {
  text.value = ''
  void router.replace({ query: { ...route.query, q: undefined, category: undefined } })
}

const { data, error, isPending, refetch, hasNextPage, fetchNextPage, isFetching } = useInfiniteQuery({
  queryKey: computed(() => ['group', props.group.id, 'expenses', filters.value]),
  queryFn: ({ pageParam }) => fetchExpensePage(props.group.id, props.me.id, filters.value, pageParam),
  initialPageParam: undefined as ExpenseCursor | undefined,
  getNextPageParam: (page) => {
    const last = page.at(-1)
    return page.length === PAGE_SIZE && last ? { spentOn: last.spentOn, createdAt: last.createdAt } : undefined
  },
  // A category in the address can only be checked against the list of categories.
  enabled: () => !route.query.category || categories.value !== undefined,
  staleTime: 0,
})
const days = computed(() => groupByDay(data.value?.pages.flat() ?? []))

const money = (amount: bigint) => formatMoney(amount, props.group.currency)
function paidBy({ payers, amount }: ExpenseListItem): string {
  const [first] = payers
  return payers.length === 1 && first ? `${props.nameOf(first.memberId)} paid ${money(amount)}` : `${payers.length} people paid ${money(amount)}`
}

/** What this one expense means for the user: paid minus their own share. */
function myPart({ payers, myShare }: ExpenseListItem): { text: string; amount?: bigint; look?: string } {
  const paid = sum(payers.filter((row) => row.memberId === props.me.id).map((row) => row.amount))
  const lent = paid - (myShare ?? 0n)
  if (myShare === null && paid === 0n) return { text: 'Not included' }
  if (lent > 0n) return { text: 'You lent', amount: lent, look: 'text-success' }
  if (lent < 0n) return { text: 'You borrowed', amount: -lent, look: 'text-error' }
  return { text: 'You paid your part' }
}
</script>

<template>
  <div v-if="isFiltered || text || days.length > 0" class="filters">
    <v-text-field
      v-model="text" label="Search expenses" type="search" :prepend-inner-icon="mdiMagnify" density="comfortable" hide-details clearable single-line
      rounded autocomplete="off" class="search" />
    <v-chip v-if="category" closable color="primary" size="large" close-label="Show all categories" @click:close="clear">{{ category.name }}</v-chip>
  </div>

  <PageLoading v-if="isPending" />
  <LoadError v-else-if="!data" title="The expenses did not load" :error="error" @retry="refetch()" />
  <EmptyState
    v-else-if="days.length === 0 && isFiltered" class="card" :icon="mdiMagnify" title="Nothing found" text="No expense in this group matches."
    action-text="Show all" @action="clear" />
  <EmptyState
    v-else-if="days.length === 0 && memberCount === 1" class="card" :icon="mdiAccountPlus" title="You are the only one here"
    text="Invite your friends, or add them as guests in the group settings. Then add the first expense." action-text="Invite people"
    @action="$emit('invite')" />
  <EmptyState
    v-else-if="days.length === 0" class="card" :icon="mdiReceiptText" title="No expenses yet"
    text="Add the first one with the plus button, and everyone sees their share." />
  <div v-else class="stack">
    <section v-for="day in days" :key="day.date">
      <h2 class="day small muted">{{ formatDay(day.date) }}</h2>
      <ul class="card rows">
        <li v-for="expense in day.rows" :key="expense.id">
          <ListRow :title="expense.description" :to="`/groups/${group.id}/expenses/${expense.id}`">
            <template #start><IconTile :icon="lookOf(expense.categoryId).icon" :color="lookOf(expense.categoryId).color" /></template>
            <v-icon v-if="expense.isRepeating" :icon="mdiRepeat" size="16" aria-label="Repeats" role="img" /> {{ paidBy(expense) }}
            <template #end>
              <span class="small d-block" :class="myPart(expense).look ?? 'muted'">{{ myPart(expense).text }}</span>
              <strong v-if="myPart(expense).amount" class="money" :class="myPart(expense).look">{{ money(myPart(expense).amount!) }}</strong>
            </template>
          </ListRow>
        </li>
      </ul>
    </section>
    <ShowMore v-if="hasNextPage" :loading="isFetching" @click="fetchNextPage()" />
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.search {
  flex: 1 1 200px;
}

.day {
  margin: 0 0 8px 12px;
  font-weight: 650;
}
</style>
