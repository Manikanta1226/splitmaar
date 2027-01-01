<script setup lang="ts">
import { mdiArrowDown, mdiArrowUp, mdiChartBar, mdiChevronLeft, mdiChevronRight } from '@mdi/js'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CategoryBars from '@/components/CategoryBars.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import EmptyState from '@/components/EmptyState.vue'
import ExportCard from '@/components/ExportCard.vue'
import HeroAmount from '@/components/HeroAmount.vue'
import HeroCard from '@/components/HeroCard.vue'
import LoadError from '@/components/LoadError.vue'
import MainHeader from '@/components/MainHeader.vue'
import MonthChanges from '@/components/MonthChanges.vue'
import PageLoading from '@/components/PageLoading.vue'
import SpendingCalendar from '@/components/SpendingCalendar.vue'
import TrendChart from '@/components/TrendChart.vue'
import { useCategories } from '@/composables/useCategories'
import { useDays, useOutlook } from '@/composables/useOutlook'
import { useProfile } from '@/composables/useProfile'
import { TREND_MONTHS, trendOf, useSpending } from '@/composables/useSpending'
import { addMonths, formatMonth, formatShortDate, formatShortMonth, monthOf } from '@/domain/dates'
import { formatMoney, formatWhole } from '@/domain/money'
import { compareMonths, roughly } from '@/domain/outlook'
import { byCategory, currenciesOf, spentIn } from '@/domain/spending'

const route = useRoute()
const router = useRouter()

const { today, lastDay, forecastFor } = useOutlook()

// The month and the currency are kept in the address.
const thisMonth = monthOf(today)
const month = computed(() => {
  const asked = `${String(route.query.month)}-01`
  return /^20\d\d-(0[1-9]|1[0-2])-01$/.test(asked) && asked <= thisMonth ? asked : thisMonth
})
const goToMonth = (count: number) => {
  const next = addMonths(month.value, count)
  void router.replace({ query: { ...route.query, month: next === thisMonth ? undefined : next.slice(0, 7) } })
}

const spendingQuery = useSpending(() => month.value)
const { profileQuery, profile } = useProfile()
const { categoriesQuery } = useCategories()
const queries = [spendingQuery, profileQuery, categoriesQuery]
const isReady = computed(() => queries.every((query) => query.data.value))
const failed = computed(() => queries.find((query) => query.isError.value && !query.data.value))

const rows = computed(() => spendingQuery.data.value ?? [])
const currencies = computed(() => currenciesOf(rows.value, profile.value?.default_currency ?? 'INR'))
const currency = computed({
  get: () => currencies.value.find((code) => code === route.query.currency) ?? currencies.value[0]!,
  set: (value) => void router.replace({ query: { ...route.query, currency: value } }),
})

const total = computed(() => spentIn(rows.value, month.value, currency.value))
const categories = computed(() => byCategory(rows.value, month.value, currency.value))

// Day by day, also against the month before. It is extra, so the page does not wait for it.
const { data: days } = useDays(() => month.value)
const isThisMonth = computed(() => month.value === thisMonth)
const forecast = computed(() => (isThisMonth.value ? forecastFor(currency.value) : null))
const comparison = computed(() => {
  if (!days.value) return undefined
  const { now, before, changes } = compareMonths(days.value, month.value, today, currency.value)
  if (now === 0n || before === 0n) return undefined
  const previous = formatShortMonth(addMonths(month.value, -1))
  const size = formatMoney(now > before ? now - before : before - now, currency.value)
  const than = isThisMonth.value ? `at this point in ${previous}` : `in ${previous}`
  return { changes, previous, isMore: now > before, text: now === before ? `The same as ${than}` : `${size} ${now > before ? 'more' : 'less'} than ${than}` }
})

const trendPoints = computed(() =>
  trendOf(rows.value, month.value, currency.value).map((point) => ({
    key: point.month, label: formatShortMonth(point.month), title: formatMonth(point.month), amount: point.amount,
  })),
)
</script>

<template>
  <div class="page">
    <MainHeader title="Insights" />
    <div class="month card mb-4">
      <v-btn :icon="mdiChevronLeft" variant="text" aria-label="Earlier month" :disabled="month <= '2000-01-01'" @click="goToMonth(-1)" />
      <span class="heading-2" aria-live="polite">{{ formatMonth(month) }}</span>
      <v-btn :icon="mdiChevronRight" variant="text" aria-label="Later month" :disabled="month >= thisMonth" @click="goToMonth(1)" />
    </div>

    <template v-if="isReady">
      <ChoiceChips
        v-if="currencies.length > 1" v-model="currency" label="Currency" :items="currencies.map((code) => ({ value: code, title: code }))" class="mb-4" />
      <div class="columns">
        <div class="stack">
          <HeroCard>
            <h2 class="muted">Spent</h2>
            <HeroAmount :text="formatMoney(total, currency)" />
            <p v-if="comparison" class="strong mt-1" data-testid="comparison"><v-icon :icon="comparison.isMore ? mdiArrowUp : mdiArrowDown" size="18" /> {{ comparison.text }}</p>
            <p v-if="forecast" data-testid="forecast">About <strong class="money">{{ formatWhole(roughly(forecast), currency) }}</strong> likely by {{ formatShortDate(lastDay) }}</p>
            <p class="small muted mt-1">Your personal expenses and your own share in groups. Payments between friends do not count.</p>
          </HeroCard>
          <section class="card pad">
            <h2 class="mb-4">By category</h2>
            <CategoryBars v-if="categories.length > 0" :rows="categories" :currency="currency" />
            <EmptyState v-else :icon="mdiChartBar" title="Nothing spent" text="There are no expenses in this month." />
          </section>
          <section v-if="comparison && comparison.changes.length > 0" class="card pad">
            <h2>What changed since {{ comparison.previous }}</h2>
            <p v-if="isThisMonth" class="small muted">Up to the same day of the month</p>
            <MonthChanges :changes="comparison.changes" :currency="currency" />
          </section>
        </div>
        <div class="stack">
          <section v-if="days && total > 0n" class="card pad">
            <h2 class="mb-3">Day by day</h2>
            <SpendingCalendar :rows="days" :month="month" :currency="currency" :today="today" />
          </section>
          <section class="card pad">
            <h2 class="mb-4">{{ TREND_MONTHS }} months to {{ formatMonth(month) }}</h2>
            <TrendChart :points="trendPoints" :currency="currency" unit="Month" />
          </section>
          <ExportCard :month="month" />
        </div>
      </div>
    </template>
    <LoadError v-else-if="failed" title="Your spending did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else hero />
  </div>
</template>

<style scoped>
.month {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px;
  border-radius: 999px;
}
</style>
