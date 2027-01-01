import { sum } from './money'

// What one person spent: personal expenses plus their own share of group expenses.
// Payments between friends are not spending. The database adds it up per month,
// currency and category, and nothing here ever adds two currencies together.

export interface SpendingRow {
  /** The first day of the month. */
  month: string
  currency: string
  categoryId: string
  amount: bigint
}

export interface CategoryTotal {
  categoryId: string
  amount: bigint
}

/** The currencies that were used, with the preferred one first. It is there even when nothing was spent in it. */
export function currenciesOf(rows: readonly SpendingRow[], preferred: string): string[] {
  const others = new Set(rows.map((row) => row.currency))
  others.delete(preferred)
  return [preferred, ...[...others].sort()]
}

export const spentIn = (rows: readonly SpendingRow[], month: string, currency: string, categoryId?: string): bigint =>
  sum(
    rows
      .filter((row) => row.month === month && row.currency === currency && (categoryId === undefined || row.categoryId === categoryId))
      .map((row) => row.amount),
  )

/** The largest first. */
export function byCategory(rows: readonly SpendingRow[], month: string, currency: string): CategoryTotal[] {
  return rows
    .filter((row) => row.month === month && row.currency === currency && row.amount > 0n)
    .map(({ categoryId, amount }) => ({ categoryId, amount }))
    .sort((a, b) => (a.amount === b.amount ? (a.categoryId < b.categoryId ? -1 : 1) : a.amount > b.amount ? -1 : 1))
}

/** Rounded to a whole number. Only for showing: amounts themselves are never rounded. */
export const percentOf = (part: bigint, whole: bigint): number => (whole === 0n ? 0 : Number((part * 200n + whole) / (whole * 2n)))

export type BudgetState = 'ok' | 'near' | 'over'

/** "near" from 80% of the limit, "over" from 100%. */
export function budgetState(spent: bigint, limit: bigint): BudgetState {
  if (spent >= limit) return 'over'
  return spent * 100n >= limit * 80n ? 'near' : 'ok'
}
