import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sum } from './money'
import { budgetState, byCategory, currenciesOf, percentOf, spentIn, type SpendingRow } from './spending'

const row = (month: string, currency: string, categoryId: string, amount: bigint): SpendingRow => ({ month, currency, categoryId, amount })
const rows = [
  row('2026-11-01', 'INR', 'food', 5000n),
  row('2026-12-01', 'INR', 'food', 1000n),
  row('2026-12-01', 'INR', 'rent', 9000n),
  row('2026-12-01', 'USD', 'food', 700n),
]

describe('spending', () => {
  it('adds up one month in one currency', () => {
    expect(spentIn(rows, '2026-12-01', 'INR')).toBe(10_000n)
    expect(spentIn(rows, '2026-12-01', 'USD')).toBe(700n)
    expect(spentIn(rows, '2026-12-01', 'INR', 'food')).toBe(1000n)
    expect(spentIn(rows, '2026-10-01', 'INR')).toBe(0n)
  })

  it('lists the currencies with the preferred one first', () => {
    expect(currenciesOf(rows, 'USD')).toEqual(['USD', 'INR'])
    expect(currenciesOf(rows, 'EUR')).toEqual(['EUR', 'INR', 'USD'])
    expect(currenciesOf([], 'INR')).toEqual(['INR'])
  })

  it('ranks the categories of a month', () => {
    expect(byCategory(rows, '2026-12-01', 'INR')).toEqual([{ categoryId: 'rent', amount: 9000n }, { categoryId: 'food', amount: 1000n }])
  })

  it('has categories that add up to the total, for any spending', async () => {
    const spending = fc.array(
      fc.record({
        month: fc.constantFrom('2026-11-01', '2026-12-01'),
        currency: fc.constantFrom('INR', 'USD'),
        categoryId: fc.constantFrom('a', 'b', 'c'),
        amount: fc.bigInt(1n, 10n ** 13n),
      }),
    )
    await fc.assert(
      fc.property(spending, (list) => {
        const ranked = byCategory(list, '2026-12-01', 'INR')
        expect(sum(ranked.map((item) => item.amount))).toBe(spentIn(list, '2026-12-01', 'INR'))
        ranked.forEach((item, index) => index > 0 && expect(item.amount <= ranked[index - 1]!.amount).toBe(true))
      }),
    )
  })

  it('rounds a percentage to the nearest whole number', () => {
    expect(percentOf(1n, 3n)).toBe(33)
    expect(percentOf(2n, 3n)).toBe(67)
    expect(percentOf(1n, 200n)).toBe(1)
    expect(percentOf(250n, 100n)).toBe(250)
    expect(percentOf(5n, 0n)).toBe(0)
  })
})

describe('budgetState', () => {
  it('warns from exactly 80% and again from exactly 100%', () => {
    expect(budgetState(0n, 10_000n)).toBe('ok')
    expect(budgetState(7999n, 10_000n)).toBe('ok')
    expect(budgetState(8000n, 10_000n)).toBe('near')
    expect(budgetState(9999n, 10_000n)).toBe('near')
    expect(budgetState(10_000n, 10_000n)).toBe('over')
    expect(budgetState(10_001n, 10_000n)).toBe('over')
  })

  it('does not round when 80% is not a whole number of paise', () => {
    // 80% of 101 is 80.8.
    expect(budgetState(80n, 101n)).toBe('ok')
    expect(budgetState(81n, 101n)).toBe('near')
  })
})
