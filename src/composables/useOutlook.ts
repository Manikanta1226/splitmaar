import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchRecurring } from '@/api/personal'
import { fetchRepeats } from '@/api/repeats'
import { fetchDailySpending } from '@/api/spending'
import { addDays, addMonths, lastDayOf, localDate, monthOf } from '@/domain/dates'
import { sum } from '@/domain/money'
import { forecastMonth, HISTORY_MONTHS, occurrences, safePerDay, type Bill } from '@/domain/outlook'
import { useCategories } from './useCategories'

/** The user's own spending day by day, for a month and the ones before it that it is compared with. */
export function useDays(month: () => string) {
  return useQuery({
    queryKey: computed(() => ['personal', 'days', month()]),
    queryFn: () => fetchDailySpending(addMonths(month(), -HISTORY_MONTHS), lastDayOf(month())),
    // Friends change the shares too, so every visit asks again.
    staleTime: 0,
  })
}

/** What is known about the coming weeks: bills that repeat, and where this month is heading. */
export function useOutlook() {
  const today = localDate()
  const month = monthOf(today)
  const lastDay = lastDayOf(month)
  const horizon = addDays(today, 30)

  const { data: days } = useDays(() => month)
  const { data: rules } = useQuery({ queryKey: ['personal', 'recurring'], queryFn: fetchRecurring, staleTime: 0 })
  const { data: repeats } = useQuery({ queryKey: ['personal', 'bills'], queryFn: () => fetchRepeats(), staleTime: 0 })
  const { nameOfCategory } = useCategories()

  /** The next 30 days, the first one first. Those of today are already among the expenses. */
  const bills = computed<Bill[]>(() => [
    ...(rules.value ?? []).flatMap((rule) =>
      occurrences(rule.nextOn, rule.startOn, rule.frequency, horizon, rule.endOn).map((on) => ({
        id: `${rule.id} ${on}`, title: rule.description || nameOfCategory(rule.categoryId), on, amount: rule.amount, currency: rule.currency,
        to: `/personal/recurring/${rule.id}`, groupName: null, categoryId: rule.categoryId,
      }))),
    ...(repeats.value ?? []).filter((row) => !row.isPaused && row.myShare > 0n).flatMap((row) =>
      occurrences(row.nextOn, row.nextOn, row.frequency, horizon, null).map((on) => ({
        id: `${row.id} ${on}`, title: row.description, on, amount: row.myShare, currency: row.currency,
        to: row.isDeleted ? `/groups/${row.groupId}` : `/groups/${row.groupId}/expenses/${row.expenseId}`, groupName: row.groupName, categoryId: row.categoryId,
      }))),
  ].filter((bill) => bill.on > today).sort((a, b) => (a.on === b.on ? a.title.localeCompare(b.title) : a.on < b.on ? -1 : 1)))

  /** The bills that are still coming this month. */
  const billsLeft = (currency: string): bigint => sum(bills.value.filter((bill) => bill.currency === currency && bill.on <= lastDay).map((bill) => bill.amount))

  return {
    today,
    lastDay,
    bills,
    billsLeft,
    /** Null on the last day, and while it is too early to say. */
    forecastFor: (currency: string): bigint | null => (days.value && today < lastDay ? forecastMonth(days.value, today, currency, billsLeft(currency)) : null),
    /** What can be spent on each day, today included, so that this budget also covers the bills to come. */
    safeIn: ({ amount, spent, currency }: { amount: bigint; spent: bigint; currency: string }): bigint => safePerDay(amount - spent - billsLeft(currency), today, lastDay),
  }
}
