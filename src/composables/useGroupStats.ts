import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchGroupStats } from '@/api/stats'
import type { Group } from '@/api/groups'
import { localDate } from '@/domain/dates'
import { safePerDay } from '@/domain/outlook'
import { budgetState } from '@/domain/spending'

/** What the group spent, and how that compares with its budget. */
export function useGroupStats(group: () => Group | null | undefined, enabled: () => boolean = () => true) {
  const statsQuery = useQuery({
    queryKey: computed(() => ['group', group()?.id, 'stats']),
    queryFn: () => fetchGroupStats(group()!.id),
    enabled: () => Boolean(group()) && enabled(),
    staleTime: 0,
  })
  const budget = computed(() => {
    const { budget: amount, budget_until: until, currency } = group() ?? {}
    const spent = statsQuery.data.value?.total
    if (!amount || spent === undefined || !currency) return undefined
    const perDay = until && until >= localDate() ? safePerDay(amount - spent, localDate(), until) : undefined
    return { name: 'Group budget', amount, spent, currency, state: budgetState(spent, amount), until, perDay }
  })
  return { statsQuery, stats: statsQuery.data, budget }
}
