// Random but realistic groups and bills, shared by the property tests.
import * as fc from 'fast-check'
import type { ExpenseRecord, Transfer } from './balances'
import { MAX_AMOUNT } from './money'
import { splitExpense, type SplitInput } from './split'

export const memberIds = fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 12 })
/** Small amounts are the hardest to divide, so they come up often. */
export const total = fc.oneof(fc.bigInt(1n, 50n), fc.bigInt(1n, 1_000_000n), fc.bigInt(1n, MAX_AMOUNT))

const someOf = (ids: string[]) => fc.subarray(ids, { minLength: 1 })

/** Cuts amount into one part per id. The parts add up to it exactly, and some may be zero. */
const cut = (amount: bigint, ids: string[]) =>
  fc.array(fc.bigInt(0n, amount), { minLength: ids.length - 1, maxLength: ids.length - 1 }).map((points) => {
    const edges = [0n, ...points.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), amount]
    return ids.map((id, index) => ({ id, part: edges[index + 1]! - edges[index]! }))
  })

/** A valid split of the amount by any of the five methods. */
export const validSplit = (amount: bigint, ids: string[]): fc.Arbitrary<SplitInput> =>
  someOf(ids).chain((chosen) =>
    fc.oneof(
      fc.constant<SplitInput>({ method: 'equal', memberIds: chosen }),
      cut(amount, chosen).map<SplitInput>((rows) => ({
        method: 'exact',
        amounts: rows.map(({ id, part }) => ({ memberId: id, amount: part })),
      })),
      cut(10_000n, chosen).map<SplitInput>((rows) => ({
        method: 'percentage',
        percentages: rows.map(({ id, part }) => ({ memberId: id, basisPoints: part })),
      })),
      fc
        .array(fc.bigInt(0n, 20n), { minLength: chosen.length, maxLength: chosen.length })
        .filter((counts) => counts.some((count) => count > 0n))
        .map<SplitInput>((counts) => ({
          method: 'shares',
          shares: chosen.map((memberId, index) => ({ memberId, count: counts[index]! })),
        })),
      fc
        .array(fc.record({ cost: fc.bigInt(1n, amount), memberIds: someOf(ids) }), { minLength: 1, maxLength: 8 })
        .map<SplitInput>((items) => {
          // Keep the items that fit. The rest of the bill is tax and tip.
          let left = amount
          const fitting = items.flatMap(({ cost, memberIds }) => {
            if (cost > left) return []
            left -= cost
            return [{ amount: cost, memberIds }]
          })
          return { method: 'itemised', items: fitting }
        }),
    ),
  )

export const expense = (ids: string[]): fc.Arbitrary<ExpenseRecord> =>
  total.chain((amount) =>
    fc
      .tuple(
        someOf(ids).chain((payers) => cut(amount, payers)),
        validSplit(amount, ids),
      )
      .map(([paid, input]) => ({
        payers: paid.filter(({ part }) => part > 0n).map(({ id, part }) => ({ memberId: id, amount: part })),
        splits: splitExpense(amount, input).shares,
      })),
  )

export const settlement = (ids: string[]): fc.Arbitrary<Transfer> =>
  fc.record({ pair: fc.subarray(ids, { minLength: 2, maxLength: 2 }), swap: fc.boolean(), amount: total }).map(
    ({ pair: [a, b], swap, amount }) => ({ fromMemberId: swap ? b! : a!, toMemberId: swap ? a! : b!, amount }),
  )

/** A group of two or more with its expenses and settlements. */
export const group = fc.uniqueArray(fc.uuid(), { minLength: 2, maxLength: 8 }).chain((ids) =>
  fc.record({
    ids: fc.constant(ids),
    expenses: fc.array(expense(ids), { maxLength: 12 }),
    settlements: fc.array(settlement(ids), { maxLength: 8 }),
  }),
)
