<script setup lang="ts">
import { mdiMagnify, mdiReceiptText, mdiTune } from '@mdi/js'
import { useInfiniteQuery } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PAGE_SIZE, type ExpenseCursor } from '@/api/expenses'
import { fetchPersonalPage, type PersonalFilters } from '@/api/personal'
import { useCategories } from '@/composables/useCategories'
import { formatDay, groupByDay } from '@/domain/dates'
import { formatMoney, parseMoney } from '@/domain/money'
import { paymentMethodTitle } from '@/labels'
import { useSessionStore } from '@/stores/session'
import EmptyState from './EmptyState.vue'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'
import LoadError from './LoadError.vue'
import PageLoading from './PageLoading.vue'
import ShowMore from './ShowMore.vue'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const { categories, nameOfCategory, lookOfCategory } = useCategories()

// The filters are kept in the address, so going back from an expense returns to the same list.
const KEYS = ['q', 'category', 'from', 'to', 'min', 'max'] as const
type Fields = Record<(typeof KEYS)[number], string | null>
const read = (): Fields =>
  Object.fromEntries(KEYS.map((key) => [key, typeof route.query[key] === 'string' ? route.query[key] : null])) as Fields
const isSame = (a: Fields, b: Fields) => KEYS.every((key) => (a[key] ?? '') === (b[key] ?? ''))

const fields = ref(read())
let written = read()
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  fields,
  (value) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      written = { ...value }
      const others = Object.fromEntries(Object.entries(route.query).filter(([key]) => !(KEYS as readonly string[]).includes(key)))
      const used = Object.fromEntries(KEYS.filter((key) => value[key]).map((key) => [key, value[key]]))
      void router.replace({ query: { ...others, ...used } })
    }, 300)
  },
  { deep: true },
)
// For example after pressing "Personal" in the navigation. Not for our own change, because the user may have typed more by then.
watch(() => route.query, () => { if (!isSame(read(), written)) fields.value = written = read() })
onBeforeUnmount(() => clearTimeout(timer))

const amountError = (text: string | null) => (text && parseMoney(text) === null ? 'Enter an amount like 250' : '')
const isDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text)
const filters = computed<PersonalFilters>(() => {
  const { q, category, from, to, min, max } = read()
  return {
    text: q?.trim() || undefined,
    categoryId: categories.value?.find(({ id }) => id === category)?.id,
    from: from && isDate(from) ? from : undefined,
    to: to && isDate(to) ? to : undefined,
    min: (min && parseMoney(min)) || undefined,
    max: (max && parseMoney(max)) || undefined,
  }
})
const isFiltered = computed(() => Object.values(filters.value).some((value) => value !== undefined))
const moreCount = computed(() => KEYS.filter((key) => key !== 'q' && fields.value[key]).length)
const moreOpen = ref(moreCount.value > 0)
const clear = () => (fields.value = { q: null, category: null, from: null, to: null, min: null, max: null })

const { data, error, isPending, refetch, hasNextPage, fetchNextPage, isFetching } = useInfiniteQuery({
  // Amounts are bigint, which a key cannot hold.
  queryKey: computed(() => ['personal', 'expenses', { ...filters.value, min: filters.value.min?.toString(), max: filters.value.max?.toString() }]),
  queryFn: ({ pageParam }) => fetchPersonalPage(session.userId!, filters.value, pageParam),
  initialPageParam: undefined as ExpenseCursor | undefined,
  getNextPageParam: (page) => {
    const last = page.at(-1)
    return page.length === PAGE_SIZE && last ? { spentOn: last.spentOn, createdAt: last.createdAt } : undefined
  },
  // A category in the address can only be checked against the list of categories.
  enabled: () => session.isSignedIn && (!route.query.category || categories.value !== undefined),
  staleTime: 0,
})
const expenses = computed(() => data.value?.pages.flat() ?? [])
const days = computed(() => groupByDay(expenses.value))
type Item = (typeof expenses.value)[number]

const details = (item: Item) =>
  [item.description && nameOfCategory(item.categoryId), paymentMethodTitle(item.paymentMethod), item.isRecurring && 'Recurring'].filter(Boolean).join(' · ')
</script>

<template>
  <div class="d-flex align-center ga-2 mb-3">
    <v-text-field
      v-model="fields.q" label="Search notes" type="search" :prepend-inner-icon="mdiMagnify" density="comfortable" hide-details clearable single-line
      rounded autocomplete="off" />
    <v-btn
      variant="tonal" color="primary" height="48" :prepend-icon="mdiTune" :aria-expanded="moreOpen" aria-controls="more-filters" @click="moreOpen = !moreOpen">
      Filters{{ moreCount > 0 ? ` (${moreCount})` : '' }}
    </v-btn>
  </div>
  <div v-show="moreOpen" id="more-filters" class="card pad mb-4 stack">
    <v-select v-model="fields.category" :items="categories ?? []" item-title="name" item-value="id" label="In category" clearable hide-details />
    <div class="fields">
      <v-text-field v-model="fields.from" type="date" label="From" hide-details class="half-field" />
      <v-text-field v-model="fields.to" type="date" label="To" hide-details class="half-field" />
    </div>
    <div class="d-flex ga-3">
      <v-text-field
        v-model="fields.min" label="Lowest amount" inputmode="decimal" autocomplete="off" hide-details="auto" :error-messages="amountError(fields.min)" />
      <v-text-field
        v-model="fields.max" label="Highest amount" inputmode="decimal" autocomplete="off" hide-details="auto" :error-messages="amountError(fields.max)" />
    </div>
    <div><v-btn variant="text" color="primary" @click="clear">Clear filters</v-btn></div>
  </div>

  <PageLoading v-if="isPending" />
  <LoadError v-else-if="!data" title="Your expenses did not load" :error="error" @retry="refetch()" />
  <EmptyState
    v-else-if="expenses.length === 0 && isFiltered" class="card" :icon="mdiMagnify" title="Nothing found" text="No personal expense matches these filters."
    action-text="Clear filters" @action="clear" />
  <EmptyState
    v-else-if="expenses.length === 0" class="card" :icon="mdiReceiptText" title="No personal expenses yet"
    text="Add what you spend on your own. Only you can see it. Shared expenses are in your groups." action-text="Add the first one" to="/personal/new" />
  <div v-else class="stack">
    <section v-for="day in days" :key="day.date">
      <h2 class="day small muted">{{ formatDay(day.date) }}</h2>
      <ul class="card rows">
        <li v-for="item in day.rows" :key="item.id">
          <ListRow :title="item.description || nameOfCategory(item.categoryId)" :to="`/personal/${item.id}`">
            <template #start><IconTile :icon="lookOfCategory(item.categoryId).icon" :color="lookOfCategory(item.categoryId).color" /></template>
            <template v-if="details(item)" #default>{{ details(item) }}</template>
            <template #end><strong class="money">{{ formatMoney(item.amount, item.currency) }}</strong></template>
          </ListRow>
        </li>
      </ul>
    </section>
    <ShowMore v-if="hasNextPage" :loading="isFetching" @click="fetchNextPage()" />
  </div>
</template>

<style scoped>
.day {
  margin: 0 0 8px 12px;
  font-weight: 650;
}
</style>
