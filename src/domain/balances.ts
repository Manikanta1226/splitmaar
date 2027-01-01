import type { Share } from './money'

// Balances are always worked out from the records. Pass live records only: an edited
// expense is its latest version, and deleted ones are left out.

export interface ExpenseRecord {
  payers: Share[]
  splits: Share[]
}

/** Money from one member to another: a recorded settlement, or a suggested payment. */
export interface Transfer {
  fromMemberId: string
  toMemberId: string
  amount: bigint
}

/**
 * Paid - owed + settlements sent - settlements received, for each member.
 * Above zero: the group owes them. Below zero: they owe the group.
 */
export function netBalances(
  memberIds: readonly string[],
  expenses: readonly ExpenseRecord[],
  settlements: readonly Transfer[],
): Map<string, bigint> {
  const balances = new Map(memberIds.map((id) => [id, 0n]))
  const add = (id: string, amount: bigint) => balances.set(id, (balances.get(id) ?? 0n) + amount)

  for (const { payers, splits } of expenses) {
    for (const row of payers) add(row.memberId, row.amount)
    for (const row of splits) add(row.memberId, -row.amount)
  }
  for (const { fromMemberId, toMemberId, amount } of settlements) {
    add(fromMemberId, amount)
    add(toMemberId, -amount)
  }
  return balances
}

export interface CurrencyTotal {
  currency: string
  youOwe: bigint
  youAreOwed: bigint
}

/** Adds up one person's balances across groups. Currencies are never mixed. */
export function totalsByCurrency(balances: readonly { currency: string; amount: bigint }[]): CurrencyTotal[] {
  const totals = new Map<string, CurrencyTotal>()
  for (const { currency, amount } of balances) {
    const total = totals.get(currency) ?? { currency, youOwe: 0n, youAreOwed: 0n }
    if (amount < 0n) total.youOwe -= amount
    else total.youAreOwed += amount
    totals.set(currency, total)
  }
  return [...totals.values()]
}
