import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import type { Group } from '@/api/groups'
import { fetchBalances, fetchDebts } from '@/api/settlements'
import type { Transfer } from '@/domain/balances'
import { directPayments, simplifyDebts } from '@/domain/debts'

/** Everyone's balance in a group, and the payments that would settle it. */
export function useBalances(group: () => Group) {
  const balancesQuery = useQuery({
    queryKey: computed(() => ['group', group().id, 'balances']),
    queryFn: () => fetchBalances(group().id),
    staleTime: 0,
  })
  const debtsQuery = useQuery({
    queryKey: computed(() => ['group', group().id, 'debts']),
    queryFn: () => fetchDebts(group().id),
    enabled: () => !group().simplify_debts,
    staleTime: 0,
  })

  const balances = computed(() => balancesQuery.data.value && new Map(balancesQuery.data.value.map((row) => [row.memberId, row.amount])))
  const payments = computed<Transfer[] | undefined>(() => {
    if (group().simplify_debts) return balances.value && simplifyDebts(balances.value)
    const formerIds = group().group_members.filter((member) => member.left_at).map((member) => member.id)
    return debtsQuery.data.value && directPayments(debtsQuery.data.value, formerIds)
  })

  return {
    balances,
    payments,
    error: computed(() => balancesQuery.error.value ?? debtsQuery.error.value),
    retry: () => void Promise.all([balancesQuery.refetch(), group().simplify_debts || debtsQuery.refetch()]),
  }
}
