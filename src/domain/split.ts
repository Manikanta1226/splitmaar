import { allocate, sum, type Share } from './money'

export type SplitInput =
  | { method: 'equal'; memberIds: string[] }
  | { method: 'exact'; amounts: Share[] }
  /** 100% is 10000 basis points, so 33.33% is 3333. */
  | { method: 'percentage'; percentages: { memberId: string; basisPoints: bigint }[] }
  | { method: 'shares'; shares: { memberId: string; count: bigint }[] }
  /** Whatever the items do not cover is tax and tip. */
  | { method: 'itemised'; items: { amount: bigint; memberIds: string[] }[] }

export type SplitProblem =
  | { code: 'no_total' }
  | { code: 'no_members' }
  /** Money still to assign. Negative when too much is assigned. */
  | { code: 'amount_left'; left: bigint }
  /** Basis points still to assign. Negative above 100%. */
  | { code: 'percent_left'; left: bigint }
  /** Total of the items that nobody is assigned to. */
  | { code: 'items_unassigned'; amount: bigint }
  /** How far the items exceed the expense total. */
  | { code: 'items_over_total'; amount: bigint }

export interface SplitResult {
  /** Exact when problem is null. Otherwise a preview of what is assigned so far. */
  shares: Share[]
  problem: SplitProblem | null
}

const ONE_HUNDRED_PERCENT = 10_000n

/**
 * Works out each person's share of an expense. Leave a member out of the input to
 * exclude them. Payments by several people follow the same rule as 'exact'.
 */
export function splitExpense(total: bigint, input: SplitInput): SplitResult {
  if (total <= 0n) return { shares: [], problem: { code: 'no_total' } }

  switch (input.method) {
    case 'equal':
      if (input.memberIds.length === 0) return { shares: [], problem: { code: 'no_members' } }
      return exact(total, input.memberIds.map((memberId) => ({ memberId, weight: 1n })))

    case 'exact': {
      if (input.amounts.length === 0) return { shares: [], problem: { code: 'no_members' } }
      if (input.amounts.some((row) => row.amount < 0n)) throw new RangeError('A share cannot be negative')
      const left = total - sum(input.amounts.map((row) => row.amount))
      return { shares: input.amounts, problem: left === 0n ? null : { code: 'amount_left', left } }
    }

    case 'percentage': {
      const rows = input.percentages
      if (rows.length === 0) return { shares: [], problem: { code: 'no_members' } }
      const left = ONE_HUNDRED_PERCENT - sum(rows.map((row) => row.basisPoints))
      if (left === 0n) return exact(total, rows.map((row) => ({ memberId: row.memberId, weight: row.basisPoints })))
      return {
        shares: rows.map((row) => ({ memberId: row.memberId, amount: (total * row.basisPoints) / ONE_HUNDRED_PERCENT })),
        problem: { code: 'percent_left', left },
      }
    }

    case 'shares':
      if (sum(input.shares.map((row) => row.count)) === 0n) return { shares: [], problem: { code: 'no_members' } }
      return exact(total, input.shares.map((row) => ({ memberId: row.memberId, weight: row.count })))

    case 'itemised':
      return splitItems(total, input.items)
  }
}

function exact(total: bigint, weights: { memberId: string; weight: bigint }[]): SplitResult {
  return { shares: allocate(total, weights), problem: null }
}

function splitItems(total: bigint, items: { amount: bigint; memberIds: string[] }[]): SplitResult {
  if (items.some((item) => item.amount <= 0n)) throw new RangeError('An item must cost more than zero')
  const assigned = items.filter((item) => item.memberIds.length > 0)
  if (assigned.length === 0) return { shares: [], problem: { code: 'no_members' } }

  // Weights are each person's exact part of the items, over a common denominator, so
  // the bill is rounded once at the end and not once per item.
  const denominator = assigned.map((item) => BigInt(item.memberIds.length)).reduce(leastCommonMultiple)
  const parts = new Map<string, bigint>()
  for (const { amount, memberIds } of assigned) {
    if (new Set(memberIds).size !== memberIds.length) throw new RangeError('A member is listed twice on one item')
    for (const memberId of memberIds) {
      parts.set(memberId, (parts.get(memberId) ?? 0n) + (amount * denominator) / BigInt(memberIds.length))
    }
  }
  const weights = [...parts].map(([memberId, weight]) => ({ memberId, weight }))

  const itemTotal = sum(items.map((item) => item.amount))
  const assignedTotal = sum(assigned.map((item) => item.amount))
  if (itemTotal > total) {
    return { shares: allocate(assignedTotal, weights), problem: { code: 'items_over_total', amount: itemTotal - total } }
  }
  if (assignedTotal < itemTotal) {
    return { shares: allocate(assignedTotal, weights), problem: { code: 'items_unassigned', amount: itemTotal - assignedTotal } }
  }
  return exact(total, weights)
}

function leastCommonMultiple(a: bigint, b: bigint): bigint {
  let [x, y] = [a, b]
  while (y !== 0n) [x, y] = [y, x % y]
  return (a / x) * b
}
