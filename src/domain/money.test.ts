import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { memberIds, total } from './arbitraries'
import { allocate, formatMoney, formatWhole, MAX_AMOUNT, parseMoney, sum, toMoneyInput } from './money'

const equal = (...ids: string[]) => ids.map((memberId) => ({ memberId, weight: 1n }))
const amounts = (shares: { amount: bigint }[]) => shares.map((share) => share.amount)

describe('toMoneyInput', () => {
  it.each([[0n, '0'], [5n, '0.05'], [25_000n, '250'], [25_050n, '250.50'], [MAX_AMOUNT, '1000000000']])('%s becomes %s and reads back the same', (amount, text) => {
    expect(toMoneyInput(amount)).toBe(text)
    expect(parseMoney(text)).toBe(amount)
  })
})

describe('allocate', () => {
  it('splits ₹100 between three as 33.34, 33.33, 33.33', () => {
    expect(allocate(10_000n, equal('a', 'b', 'c'))).toEqual([
      { memberId: 'a', amount: 3334n },
      { memberId: 'b', amount: 3333n },
      { memberId: 'c', amount: 3333n },
    ])
  })

  it('breaks ties by member id, whatever the input order, and keeps that order in the result', () => {
    expect(allocate(10_000n, equal('c', 'a', 'b'))).toEqual([
      { memberId: 'c', amount: 3333n },
      { memberId: 'a', amount: 3334n },
      { memberId: 'b', amount: 3333n },
    ])
  })

  it('gives leftover paise to the largest remainder before looking at ids', () => {
    // Exact shares are 0.2 and 0.8 paise.
    expect(amounts(allocate(1n, [{ memberId: 'a', weight: 1n }, { memberId: 'b', weight: 4n }]))).toEqual([0n, 1n])
  })

  it('handles more people than paise', () => {
    expect(amounts(allocate(2n, equal('a', 'b', 'c', 'd')))).toEqual([1n, 1n, 0n, 0n])
  })

  it('stays exact at the largest amount', () => {
    const shares = allocate(MAX_AMOUNT, [{ memberId: 'a', weight: MAX_AMOUNT - 1n }, { memberId: 'b', weight: 1n }])
    expect(amounts(shares)).toEqual([MAX_AMOUNT - 1n, 1n])
  })

  it('refuses input that has no fair answer', () => {
    expect(() => allocate(100n, [])).toThrow(RangeError)
    expect(() => allocate(100n, [{ memberId: 'a', weight: 0n }])).toThrow(RangeError)
    expect(() => allocate(100n, [{ memberId: 'a', weight: -1n }, { memberId: 'b', weight: 2n }])).toThrow(RangeError)
    expect(() => allocate(-1n, equal('a'))).toThrow(RangeError)
    expect(() => allocate(100n, equal('a', 'a'))).toThrow(/twice/)
  })

  const weighted = memberIds.chain((ids) =>
    fc
      .array(fc.bigInt(0n, 1_000_000n), { minLength: ids.length, maxLength: ids.length })
      .filter((weights) => weights.some((weight) => weight > 0n))
      .map((weights) => ids.map((memberId, index) => ({ memberId, weight: weights[index]! }))),
  )

  it('always adds up, and is never a whole paisa away from the exact share', async () => {
    await fc.assert(
      fc.property(total, weighted, (amount, weights) => {
        const shares = allocate(amount, weights)
        const weightTotal = sum(weights.map((row) => row.weight))
        expect(sum(amounts(shares))).toBe(amount)
        shares.forEach((share, index) => {
          const difference = share.amount * weightTotal - amount * weights[index]!.weight
          expect(difference < weightTotal && difference > -weightTotal).toBe(true)
          if (weights[index]!.weight === 0n) expect(share.amount).toBe(0n)
        })
      }),
    )
  })

  it('does not depend on the order of the members', async () => {
    const byId = (shares: { memberId: string; amount: bigint }[]) => new Map(shares.map((s) => [s.memberId, s.amount]))
    await fc.assert(
      fc.property(total, weighted, (amount, weights) => {
        expect(byId(allocate(amount, [...weights].reverse()))).toEqual(byId(allocate(amount, weights)))
      }),
    )
  })
})

describe('parseMoney', () => {
  it.each([
    ['100', 10_000n],
    ['100.5', 10_050n],
    ['0.01', 1n],
    ['.75', 75n],
    ['12.', 1200n],
    [' ₹ 1,23,456.50 ', 12_345_650n],
    ['1,234,567', 123_456_700n],
    ['1000000000', MAX_AMOUNT],
    // 0.1 + 0.2 style errors cannot happen: 1.15 * 100 is 114.99999999999999 in floating point.
    ['1.15', 115n],
  ])('reads "%s"', (text, expected) => {
    expect(parseMoney(text)).toBe(expected)
  })

  it.each(['', ' ', '.', '₹', 'abc', '-5', '+5', '1e5', '1.234', '1,5', '12,34', '1,2345', ',100', '1..2', '1 000', '1000000000.01', '१००'])(
    'refuses "%s"',
    (text) => {
      expect(parseMoney(text)).toBeNull()
    },
  )
})

it.each([
  [272_013n, 'INR', '₹2,720'], [12_345_699n, 'INR', '₹1,23,456'], [12_345_600n, 'USD', '$123,456'], [100n, 'INR', '₹1'], [99n, 'INR', '₹0.99'], [0n, 'INR', '₹0.00'],
])('formatWhole shows %s %s as %s', (amount, currency, expected) => expect(formatWhole(amount, currency)).toBe(expected))

describe('formatMoney', () => {
  it.each([
    [12_345_600n, 'INR', '₹1,23,456.00'],
    [5n, 'INR', '₹0.05'],
    [0n, 'INR', '₹0.00'],
    [-10_050n, 'INR', '-₹100.50'],
    [-5n, 'INR', '-₹0.05'],
    [MAX_AMOUNT, 'INR', '₹1,00,00,00,000.00'],
    [12_345_600n, 'USD', '$123,456.00'],
  ])('shows %s %s as %s', (amount, currency, expected) => {
    expect(formatMoney(amount, currency)).toBe(expected)
  })

  it('can be read back without losing a paisa', async () => {
    await fc.assert(
      fc.property(fc.bigInt(0n, MAX_AMOUNT), (amount) => {
        expect(parseMoney(formatMoney(amount, 'INR'))).toBe(amount)
      }),
    )
  })
})
