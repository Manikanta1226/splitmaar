import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchBudgets } from '@/api/personal'
import { localDate, monthOf } from '@/domain/dates'
import { budgetState, spentIn } from '@/domain/spending'
import { useCategories } from './useCategories'
import { useSpending } from './useSpending'

/** The user's budgets with what was spent this month, the overall one first. */
export function useBudgets() {
  const month = monthOf(localDate())
  const budgetsQuery = useQuery({ queryKey: ['personal', 'budgets'], queryFn: fetchBudgets })
  const spendingQuery = useSpending(() => month)
  const { categoriesQuery, nameOfCategory } = useCategories()

  const budgets = computed(() => {
    const spending = spendingQuery.data.value
    if (!budgetsQuery.data.value || !spending || !categoriesQuery.data.value) return undefined
    return budgetsQuery.data.value
      .map((budget) => {
        const spent = spentIn(spending, month, budget.currency, budget.categoryId ?? undefined)
        const name = budget.categoryId === null ? 'All spending' : nameOfCategory(budget.categoryId)
        return { ...budget, name, spent, state: budgetState(spent, budget.amount) }
      })
      .sort((a, b) => Number(b.categoryId === null) - Number(a.categoryId === null) || a.name.localeCompare(b.name))
  })
  const queries = [budgetsQuery, spendingQuery, categoriesQuery]

  return {
    month,
    budgets,
    error: computed(() => queries.find((query) => query.isError.value && !query.data.value)?.error.value),
    retry: () => void Promise.all(queries.map((query) => query.refetch())),
  }
}
export type BudgetStatus = NonNullable<ReturnType<typeof useBudgets>['budgets']['value']>[number]
