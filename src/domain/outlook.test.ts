import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareMonths, daysOfMonth, forecastMonth, heatLevels, occurrences, roughly, safePerDay, type DaySpending } from './outlook'

const spent = (date: string, amount: bigint, categoryId = 'food', currency = 'INR'): DaySpending => ({ date, amount, categoryId, currency })

describe('daysOfMonth', () => {
  it('has every day, and only one currency', () => {
    const days = daysOfMonth([spent('2026-02-03', 100n), spent('2026-02-03', 50n, 'rent'), spent('2026-02-03', 9n, 'food', 'USD'), spent('2026-03-01', 7n)], '2026-02-01', 'INR')
    expect(days).toHaveLength(28)
    expect(days[2]).toEqual({ date: '2026-02-03', amount: 150n })
    expect(days.reduce((all, day) => all + day.amount, 0n)).toBe(150n)
  })
})

describe('forecastMonth', () => {
  it('adds what the rest of earlier months cost, so the rent does not count twice', () => {
    const rows = [spent('2026-12-01', 20_000n, 'rent'), spent('2026-12-09', 500n), spent('2026-11-01', 20_000n, 'rent'), spent('2026-11-20', 3_000n), spent('2026-10-25', 1_000n)]
    expect(forecastMonth(rows, '2026-12-10', 'INR', 0n)).toBe(20_500n + 2_000n)
  })
  it('expects at least the bills that are known', () => {
    expect(forecastMonth([spent('2026-12-01', 100n), spent('2026-11-20', 300n)], '2026-12-10', 'INR', 900n)).toBe(1_000n)
  })
  it('without earlier months, goes by the middle day', () => {
    const rows = [spent('2026-12-01', 20_000n), ...[2, 3, 4, 5].map((day) => spent(`2026-12-0${day}`, 100n))]
    expect(forecastMonth(rows, '2026-12-05', 'INR', 50n)).toBe(20_400n + 100n * 26n + 50n)
    expect(forecastMonth(rows, '2026-12-04', 'INR', 0n)).toBeNull()
    expect(forecastMonth([], '2026-12-20', 'INR', 0n)).toBeNull()
  })
  it('is what was spent on the last day', () => {
    expect(forecastMonth([spent('2026-12-01', 5n), spent('2026-11-30', 9n)], '2026-12-31', 'INR', 0n)).toBe(5n)
  })
  it('is never less than what was spent already', () => {
    const row = fc.record({ day: fc.integer({ min: 1, max: 28 }), month: fc.integer({ min: 9, max: 12 }), amount: fc.bigInt(1n, 10n ** 6n) })
    void fc.assert(fc.property(fc.array(row), fc.integer({ min: 1, max: 31 }), fc.bigInt(0n, 10n ** 6n), (list, day, bills) => {
      const rows = list.map((each) => spent(`2026-${String(each.month).padStart(2, '0')}-${String(each.day).padStart(2, '0')}`, each.amount))
      const total = rows.filter((each) => each.date.startsWith('2026-12')).reduce((all, each) => all + each.amount, 0n)
      const forecast = forecastMonth(rows, `2026-12-${String(day).padStart(2, '0')}`, 'INR', bills)
      expect(forecast === null || forecast >= total).toBe(true)
    }))
  })
})

describe('safePerDay', () => {
  it('shares what is left over the days left, today included', () => {
    expect(safePerDay(7_000n, '2026-12-25', '2026-12-31')).toBe(1_000n)
    expect(safePerDay(8_000n, '2026-12-31', '2026-12-31')).toBe(8_000n)
    expect(safePerDay(1_000n, '2026-12-25', '2026-12-31')).toBe(142n)
  })
  it('is nothing when the money is gone or the last day is over', () => {
    expect(safePerDay(-500n, '2026-12-25', '2026-12-31')).toBe(0n)
    expect(safePerDay(500n, '2027-01-01', '2026-12-31')).toBe(0n)
  })
})

describe('occurrences', () => {
  it('counts from the first date', () => {
    expect(occurrences('2026-02-28', '2026-01-31', 'monthly', '2026-04-30', null)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
    expect(occurrences('2026-12-08', '2026-12-01', 'weekly', '2026-12-31', '2026-12-20')).toEqual(['2026-12-08', '2026-12-15'])
    expect(occurrences('2027-01-05', '2026-12-05', 'monthly', '2026-12-31', null)).toEqual([])
  })
})

describe('compareMonths', () => {
  const rows = [
    spent('2026-11-05', 1_000n), spent('2026-11-25', 5_000n), spent('2026-12-05', 1_500n),
    spent('2026-11-06', 10_000n, 'rent'), spent('2026-12-06', 10_000n, 'rent'), spent('2026-12-07', 20n, 'gift'),
  ]
  it('compares a running month with the same days of the last one', () => {
    expect(compareMonths(rows, '2026-12-01', '2026-12-10', 'INR')).toEqual({ now: 11_520n, before: 11_000n, changes: [] })
    expect(compareMonths([...rows, spent('2026-12-08', 900n)], '2026-12-01', '2026-12-10', 'INR').changes).toEqual([{ categoryId: 'food', now: 2_400n, before: 1_000n, difference: 1_400n }])
  })
  it('compares a finished month as a whole', () => {
    expect(compareMonths(rows, '2026-12-01', '2027-01-10', 'INR')).toMatchObject({ now: 11_520n, before: 16_000n, changes: [{ categoryId: 'food', difference: -4_500n }] })
  })
  it('does not run past the end of a short month', () => {
    expect(compareMonths([spent('2026-02-28', 5n), spent('2026-03-01', 7n)], '2026-03-01', '2026-03-31', 'INR')).toMatchObject({ now: 7n, before: 5n })
  })
})

it.each([[2_794_173n, 2_790_000n], [2_795_000n, 2_800_000n], [99_950n, 100_000n], [12_349n, 12_300n], [40n, 0n], [0n, 0n]])('%s is roughly %s', (amount, rough) => {
  expect(roughly(amount)).toBe(rough)
})

describe('heatLevels', () => {
  const levels = (...amounts: bigint[]) => heatLevels(amounts.map((amount, day) => ({ date: `2026-12-${day + 10}`, amount })))
  it('has four shades above nothing', () => expect(levels(0n, 10n, 20n, 30n, 40n)).toEqual([0, 1, 2, 3, 4]))
  it('still tells the other days apart when one is much more expensive', () => expect(levels(1_200_000n, 100n, 200n, 300n)).toEqual([4, 1, 2, 3]))
  it('gives the same amount the same shade', () => {
    expect(levels(50n, 50n, 0n)).toEqual([4, 4, 0])
    expect(levels(0n, 0n)).toEqual([0, 0])
    expect(levels(7n)).toEqual([4])
  })
})
