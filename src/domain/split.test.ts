import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { memberIds, total, validSplit } from './arbitraries'
import { sum } from './money'
import { splitExpense, type SplitInput } from './split'

const split = (amount: bigint, input: SplitInput) => {
  const { shares, problem } = splitExpense(amount, input)
  return { shares: Object.fromEntries(shares.map((share) => [share.memberId, share.amount])), problem }
}

describe('equal', () => {
  it('divides uneven paise', () => {
    expect(split(10_000n, { method: 'equal', memberIds: ['a', 'b', 'c'] })).toEqual({
      shares: { a: 3334n, b: 3333n, c: 3333n },
      problem: null,
    })
  })

  it('gives everything to a single member', () => {
    expect(split(999n, { method: 'equal', memberIds: ['a'] })).toEqual({ shares: { a: 999n }, problem: null })
  })

  it('needs someone to split between', () => {
    expect(split(100n, { method: 'equal', memberIds: [] }).problem).toEqual({ code: 'no_members' })
  })
})

describe('exact amounts', () => {
  const amounts = (a: bigint, b: bigint): SplitInput => ({
    method: 'exact',
    amounts: [{ memberId: 'a', amount: a }, { memberId: 'b', amount: b }],
  })

  it('accepts amounts that add up, including zero', () => {
    expect(split(1000n, amounts(1000n, 0n))).toEqual({ shares: { a: 1000n, b: 0n }, problem: null })
  })

  it('says how much is left to assign, to the paisa', () => {
    expect(split(1000n, amounts(600n, 399n))).toEqual({ shares: { a: 600n, b: 399n }, problem: { code: 'amount_left', left: 1n } })
  })

  it('says how much is over', () => {
    expect(split(1000n, amounts(600n, 500n)).problem).toEqual({ code: 'amount_left', left: -100n })
  })

  it('refuses negative shares and an empty list', () => {
    expect(() => split(1000n, amounts(1100n, -100n))).toThrow(RangeError)
    expect(split(1000n, { method: 'exact', amounts: [] }).problem).toEqual({ code: 'no_members' })
  })
})

describe('percentage', () => {
  const percent = (...points: bigint[]): SplitInput => ({
    method: 'percentage',
    percentages: points.map((basisPoints, index) => ({ memberId: 'abcdef'[index]!, basisPoints })),
  })

  it('divides uneven paise by the largest remainder', () => {
    // ₹1.01 at 33.33 / 33.33 / 33.34 is 33.66, 33.66 and 33.67 paise.
    expect(split(101n, percent(3333n, 3333n, 3334n))).toEqual({ shares: { a: 34n, b: 33n, c: 34n }, problem: null })
  })

  it('accepts 0% and 100%', () => {
    expect(split(101n, percent(0n, 10_000n))).toEqual({ shares: { a: 0n, b: 101n }, problem: null })
  })

  it('previews the amounts and says what is left', () => {
    expect(split(10_000n, percent(5000n, 2500n))).toEqual({ shares: { a: 5000n, b: 2500n }, problem: { code: 'percent_left', left: 2500n } })
    expect(split(10_000n, percent(9000n, 2000n)).problem).toEqual({ code: 'percent_left', left: -1000n })
  })

  it('does not accept 99.99%, even when no paisa would be missing', () => {
    expect(split(1n, percent(9999n)).problem).toEqual({ code: 'percent_left', left: 1n })
    expect(split(1n, percent()).problem).toEqual({ code: 'no_members' })
  })
})

describe('shares', () => {
  const shares = (...counts: bigint[]): SplitInput => ({
    method: 'shares',
    shares: counts.map((count, index) => ({ memberId: 'abcdef'[index]!, count })),
  })

  it('divides by the number of shares', () => {
    expect(split(1000n, shares(2n, 1n))).toEqual({ shares: { a: 667n, b: 333n }, problem: null })
  })

  it('gives nothing to a member with zero shares', () => {
    expect(split(1001n, shares(0n, 1n, 1n))).toEqual({ shares: { a: 0n, b: 501n, c: 500n }, problem: null })
  })

  it('needs at least one share', () => {
    expect(split(1000n, shares(0n, 0n)).problem).toEqual({ code: 'no_members' })
    expect(split(1000n, shares()).problem).toEqual({ code: 'no_members' })
  })
})

describe('itemised', () => {
  const items = (...rows: [bigint, string][]): SplitInput => ({
    method: 'itemised',
    items: rows.map(([amount, members]) => ({ amount, memberIds: [...members] })),
  })

  it('charges each person for their own items', () => {
    expect(split(50_000n, items([30_000n, 'a'], [20_000n, 'b']))).toEqual({ shares: { a: 30_000n, b: 20_000n }, problem: null })
  })

  it('spreads tax and tip in proportion to what each person had', () => {
    // Items ₹300 and ₹100, bill ₹460: the ₹60 of tax and tip divides 45 / 15.
    expect(split(46_000n, items([30_000n, 'a'], [10_000n, 'b'])).shares).toEqual({ a: 34_500n, b: 11_500n })
  })

  it('shares an item between several people', () => {
    expect(split(40_000n, items([30_000n, 'abc'], [10_000n, 'a'])).shares).toEqual({ a: 20_000n, b: 10_000n, c: 10_000n })
  })

  it('rounds the bill once, so many small shared items do not add up against one person', () => {
    const tea = Array.from({ length: 30 }, (): [bigint, string] => [100n, 'abc'])
    expect(split(3000n, items(...tea)).shares).toEqual({ a: 1000n, b: 1000n, c: 1000n })
  })

  it('previews assigned items and reports the unassigned ones', () => {
    expect(split(50_000n, items([30_000n, 'ab'], [20_000n, '']))).toEqual({
      shares: { a: 15_000n, b: 15_000n },
      problem: { code: 'items_unassigned', amount: 20_000n },
    })
  })

  it('reports items that cost more than the bill', () => {
    expect(split(20_000n, items([30_000n, 'a'])).problem).toEqual({ code: 'items_over_total', amount: 10_000n })
  })

  it('needs an assigned item, and refuses impossible ones', () => {
    expect(split(100n, items()).problem).toEqual({ code: 'no_members' })
    expect(split(100n, items([100n, ''])).problem).toEqual({ code: 'no_members' })
    expect(() => split(100n, items([0n, 'a']))).toThrow(RangeError)
    expect(() => split(100n, items([100n, 'aa']))).toThrow(/twice/)
  })
})

describe('every method', () => {
  it('waits for a total', () => {
    expect(split(0n, { method: 'equal', memberIds: ['a'] }).problem).toEqual({ code: 'no_total' })
    expect(split(-1n, { method: 'equal', memberIds: ['a'] }).problem).toEqual({ code: 'no_total' })
  })

  it('has shares that add up to the total and are never negative', async () => {
    const bills = fc.tuple(total, memberIds).chain(([amount, ids]) => fc.tuple(fc.constant(amount), validSplit(amount, ids)))
    const seen = new Set<string>()
    await fc.assert(
      fc.property(bills, ([amount, input]) => {
        fc.pre(!(input.method === 'itemised' && input.items.length === 0))
        const { shares, problem } = splitExpense(amount, input)
        expect(problem).toBeNull()
        expect(sum(shares.map((share) => share.amount))).toBe(amount)
        expect(shares.every((share) => share.amount >= 0n)).toBe(true)
        seen.add(input.method)
      }),
      { numRuns: 2000 },
    )
    expect([...seen].sort()).toEqual(['equal', 'exact', 'itemised', 'percentage', 'shares'])
  })
})
