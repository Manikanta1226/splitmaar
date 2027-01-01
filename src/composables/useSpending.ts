import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchSpending } from '@/api/spending'
import { addMonths, lastDayOf } from '@/domain/dates'
import { spentIn, type SpendingRow } from '@/domain/spending'

/** How many months the trend shows. */
export const TREND_MONTHS = 6

/** The user's own spending in the six months that end with this one. */
export function useSpending(month: () => string) {
  return useQuery({
    queryKey: computed(() => ['personal', 'spending', month()]),
    queryFn: () => fetchSpending(addMonths(month(), 1 - TREND_MONTHS), lastDayOf(month())),
    // Friends change the shares too, so every visit asks again.
    staleTime: 0,
  })
}

/** One amount for each of those months, the latest last. */
export const trendOf = (rows: readonly SpendingRow[], month: string, currency: string) =>
  Array.from({ length: TREND_MONTHS }, (_, index) => {
    const each = addMonths(month, index + 1 - TREND_MONTHS)
    return { month: each, amount: spentIn(rows, each, currency) }
  })
