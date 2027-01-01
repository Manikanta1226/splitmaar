import { netBalances, type ExpenseRecord, type Transfer } from './balances'
import { compareIds, sum } from './money'

interface Position {
  memberId: string
  amount: bigint
}

/**
 * "Simplify debts" on: repeatedly matches the largest debtor with the largest creditor.
 * Needs at most one payment fewer than the number of members, and settles everyone's
 * net balance exactly.
 */
export function simplifyDebts(balances: ReadonlyMap<string, bigint>): Transfer[] {
  const { debtors, creditors } = positions(balances)
  const payments: Transfer[] = []
  for (;;) {
    const debtor = largest(debtors)
    const creditor = largest(creditors)
    if (!debtor || !creditor) return payments
    const amount = debtor.amount < creditor.amount ? debtor.amount : creditor.amount
    payments.push({ fromMemberId: debtor.memberId, toMemberId: creditor.memberId, amount })
    debtor.amount -= amount
    creditor.amount -= amount
  }
}

/**
 * "Simplify debts" off: who owes whom, expense by expense, less what has been settled.
 * Debts between the same two people cancel out, so each pair appears at most once.
 */
export function pairwiseDebts(expenses: readonly ExpenseRecord[], settlements: readonly Transfer[]): Transfer[] {
  return cancelOut([...expenses.flatMap(expenseDebts), ...settlements.map((payment) => ({ ...payment, amount: -payment.amount }))])
}

/**
 * Turns the debts between pairs into payments that people can really make. Nobody's net
 * balance changes, and nobody is asked to pay someone they were not already linked to
 * by a debt, except through a person who has left.
 *
 * - Someone who left is even, so whoever owed them pays the people they owed instead.
 * - A circle (a owes b, b owes c, c owes a) is taken off, because that money would come
 *   back to where it started. A payment made while "Simplify debts" was on leaves these.
 */
export function directPayments(debts: readonly Transfer[], formerIds: readonly string[]): Transfer[] {
  let payments = cancelOut(debts)
  for (const id of formerIds) {
    const net = new Map<string, bigint>()
    for (const { fromMemberId, toMemberId, amount } of payments) {
      if (fromMemberId === id) net.set(toMemberId, amount)
      if (toMemberId === id) net.set(fromMemberId, -amount)
    }
    // Not even only while the list of members is a moment newer than the debts.
    if (sum([...net.values()]) !== 0n) continue
    payments = cancelOut([...payments.filter((row) => row.fromMemberId !== id && row.toMemberId !== id), ...lineUp(net)])
  }
  for (;;) {
    const circle = findCircle(payments)
    if (!circle) return payments
    const smallest = circle.reduce((least, { amount }) => (amount < least ? amount : least), circle[0]!.amount)
    payments = payments.flatMap((row) => {
      const amount = circle.includes(row) ? row.amount - smallest : row.amount
      return amount === 0n ? [] : [{ ...row, amount }]
    })
  }
}

/** Follows the payments from each person until one comes back to somebody on the way. */
function findCircle(payments: readonly Transfer[]): Transfer[] | undefined {
  const finished = new Set<string>()
  const follow = (id: string, path: Transfer[]): Transfer[] | undefined => {
    const start = path.findIndex((row) => row.fromMemberId === id)
    if (start !== -1) return path.slice(start)
    if (finished.has(id)) return undefined
    for (const row of payments) {
      const circle = row.fromMemberId === id ? follow(row.toMemberId, [...path, row]) : undefined
      if (circle) return circle
    }
    finished.add(id)
    return undefined
  }
  for (const { fromMemberId } of payments) {
    const circle = follow(fromMemberId, [])
    if (circle) return circle
  }
  return undefined
}

/** Adds up what each pair owes each other. Each pair appears at most once, in id order. */
function cancelOut(debts: readonly Transfer[]): Transfer[] {
  // Key: the two ids in order. Above zero: the first owes the second.
  const pairs = new Map<string, { first: string; second: string; amount: bigint }>()
  for (const { fromMemberId, toMemberId, amount } of debts) {
    const inOrder = compareIds(fromMemberId, toMemberId) < 0
    const [first, second] = inOrder ? [fromMemberId, toMemberId] : [toMemberId, fromMemberId]
    const key = `${first} ${second}`
    const pair = pairs.get(key) ?? { first, second, amount: 0n }
    pair.amount += inOrder ? amount : -amount
    pairs.set(key, pair)
  }
  return [...pairs.values()]
    .filter((pair) => pair.amount !== 0n)
    .map(({ first, second, amount }) =>
      amount > 0n
        ? { fromMemberId: first, toMemberId: second, amount }
        : { fromMemberId: second, toMemberId: first, amount: -amount },
    )
    .sort((a, b) => compareIds(a.fromMemberId, b.fromMemberId) || compareIds(a.toMemberId, b.toMemberId))
}

const expenseDebts = (expense: ExpenseRecord): Transfer[] => lineUp(netBalances([], [expense], []))

/** Lines up debtors and creditors in id order and matches the overlaps, so nothing is rounded. */
function lineUp(balances: ReadonlyMap<string, bigint>): Transfer[] {
  const { debtors, creditors } = positions(balances)
  const debts: Transfer[] = []
  let d = 0
  let c = 0
  for (;;) {
    const debtor = debtors[d]
    const creditor = creditors[c]
    if (!debtor || !creditor) return debts
    const amount = debtor.amount < creditor.amount ? debtor.amount : creditor.amount
    debts.push({ fromMemberId: debtor.memberId, toMemberId: creditor.memberId, amount })
    debtor.amount -= amount
    creditor.amount -= amount
    if (debtor.amount === 0n) d++
    if (creditor.amount === 0n) c++
  }
}

/** Splits balances into debtors and creditors, both as positive amounts in id order. */
function positions(balances: ReadonlyMap<string, bigint>): { debtors: Position[]; creditors: Position[] } {
  if (sum([...balances.values()]) !== 0n) throw new RangeError('Balances must add up to zero')
  const rows = [...balances].sort(([a], [b]) => compareIds(a, b))
  return {
    debtors: rows.filter(([, amount]) => amount < 0n).map(([memberId, amount]) => ({ memberId, amount: -amount })),
    creditors: rows.filter(([, amount]) => amount > 0n).map(([memberId, amount]) => ({ memberId, amount })),
  }
}

/** The first of the largest, so ties go to the smallest id. Undefined once all are zero. */
function largest(rows: Position[]): Position | undefined {
  let best: Position | undefined
  for (const row of rows) if (row.amount > (best?.amount ?? 0n)) best = row
  return best
}
