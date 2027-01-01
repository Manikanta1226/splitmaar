import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { group } from './arbitraries'
import { netBalances, totalsByCurrency, type ExpenseRecord, type Transfer } from './balances'
import { sum } from './money'
import { splitExpense } from './split'

const share = (memberId: string, amount: bigint) => ({ memberId, amount })
const pay = (fromMemberId: string, toMemberId: string, amount: bigint): Transfer => ({ fromMemberId, toMemberId, amount })
const equalExpense = (total: bigint, payers: Record<string, bigint>, members: string): ExpenseRecord => ({
  payers: Object.entries(payers).map(([id, amount]) => share(id, amount)),
  splits: splitExpense(total, { method: 'equal', memberIds: [...members] }).shares,
})
const net = (members: string, expenses: ExpenseRecord[], settlements: Transfer[] = []) =>
  Object.fromEntries(netBalances([...members], expenses, settlements))

describe('netBalances', () => {
  const dinner = equalExpense(30_000n, { a: 30_000n }, 'abc')

  it('is what was paid less what is owed', () => {
    expect(net('abcd', [dinner])).toEqual({ a: 20_000n, b: -10_000n, c: -10_000n, d: 0n })
  })

  it('handles several payers', () => {
    const hotel = equalExpense(10_000n, { a: 7000n, b: 3000n }, 'abc')
    expect(net('abc', [hotel])).toEqual({ a: 3666n, b: -333n, c: -3333n })
  })

  it('a full settlement brings both people to zero', () => {
    expect(net('ab', [equalExpense(10_000n, { a: 10_000n }, 'ab')], [pay('b', 'a', 5000n)])).toEqual({ a: 0n, b: 0n })
  })

  it('a partial settlement leaves the rest', () => {
    expect(net('abc', [dinner], [pay('b', 'a', 4000n)])).toEqual({ a: 16_000n, b: -6000n, c: -10_000n })
  })

  it('paying too much turns the debt around', () => {
    expect(net('ab', [equalExpense(10_000n, { a: 10_000n }, 'ab')], [pay('b', 'a', 6000n)])).toEqual({ a: -1000n, b: 1000n })
  })

  it('an expense edited after settling changes the balance by the difference', () => {
    const edited = equalExpense(36_000n, { a: 36_000n }, 'abc')
    const settled = [pay('b', 'a', 10_000n), pay('c', 'a', 10_000n)]
    expect(net('abc', [dinner], settled)).toEqual({ a: 0n, b: 0n, c: 0n })
    expect(net('abc', [edited], settled)).toEqual({ a: 4000n, b: -2000n, c: -2000n })
  })

  it('an expense deleted after settling means the money is owed back', () => {
    expect(net('abc', [], [pay('b', 'a', 10_000n)])).toEqual({ a: -10_000n, b: 10_000n, c: 0n })
  })

  it('a deleted settlement brings the debt back', () => {
    expect(net('abc', [dinner], [])).toEqual({ a: 20_000n, b: -10_000n, c: -10_000n })
  })

  it('always adds up to zero across the group', async () => {
    await fc.assert(
      fc.property(group, ({ ids, expenses, settlements }) => {
        expect(sum([...netBalances(ids, expenses, settlements).values()])).toBe(0n)
      }),
      { numRuns: 500 },
    )
  })
})

describe('totalsByCurrency', () => {
  it('keeps currencies and directions apart', () => {
    const balances = [
      { currency: 'INR', amount: 5000n },
      { currency: 'INR', amount: -2000n },
      { currency: 'USD', amount: -300n },
      { currency: 'INR', amount: 1000n },
      { currency: 'INR', amount: 0n },
    ]
    expect(totalsByCurrency(balances)).toEqual([
      { currency: 'INR', youOwe: 2000n, youAreOwed: 6000n },
      { currency: 'USD', youOwe: 300n, youAreOwed: 0n },
    ])
    expect(totalsByCurrency([])).toEqual([])
  })
})
