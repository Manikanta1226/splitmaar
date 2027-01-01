import { addDays, addMonths, daysBetween, lastDayOf, monthOf } from './dates'
import { sum } from './money'

// Looks ahead and back in one person's own spending. Everything here is about one currency.

export interface DaySpending {
  date: string
  currency: string
  categoryId: string
  amount: bigint
}

export interface DayTotal {
  date: string
  amount: bigint
}

/** Every day of the month, also the ones without spending. */
export function daysOfMonth(rows: readonly DaySpending[], month: string, currency: string): DayTotal[] {
  const totals = new Map<string, bigint>()
  for (const row of rows) if (row.currency === currency) totals.set(row.date, (totals.get(row.date) ?? 0n) + row.amount)
  return Array.from({ length: daysBetween(month, addMonths(month, 1)) }, (_, index) => {
    const date = addDays(month, index)
    return { date, amount: totals.get(date) ?? 0n }
  })
}

const between = (rows: readonly DaySpending[], currency: string, from: string, to: string): bigint =>
  sum(rows.filter((row) => row.currency === currency && row.date >= from && row.date <= to).map((row) => row.amount))

/** How many earlier months the forecast looks at. Load the days of these too. */
export const HISTORY_MONTHS = 3

/**
 * What this month will come to. The rest of the month is expected to cost what the same days
 * cost in the last three months, so rent on the first does not count twice. Without earlier
 * months it goes by the middle day so far, plus bills that are known. Null while it is too early to say.
 */
export function forecastMonth(rows: readonly DaySpending[], today: string, currency: string, bills: bigint): bigint | null {
  const month = monthOf(today)
  const soFar = between(rows, currency, month, lastDayOf(month))
  const daysLeft = daysBetween(today, lastDayOf(month))
  if (daysLeft === 0) return soFar

  const past = Array.from({ length: HISTORY_MONTHS }, (_, index) => addMonths(month, -1 - index))
    .filter((each) => between(rows, currency, each, lastDayOf(each)) > 0n)
  const day = daysBetween(month, today) + 1
  if (past.length > 0) {
    const rests = past.map((each) => between(rows, currency, addDays(each, day), lastDayOf(each)))
    const rest = sum(rests) / BigInt(past.length)
    return soFar + (rest > bills ? rest : bills)
  }
  if (day < 5 || soFar === 0n) return null
  const amounts = daysOfMonth(rows, month, currency).slice(0, day).map((row) => row.amount).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return soFar + amounts[Math.floor(day / 2)]! * BigInt(daysLeft) + bills
}

/** Three digits and then zeros, because an estimate is not exact to the rupee. */
export function roughly(amount: bigint): bigint {
  let step = 100n
  while (amount / step >= 1000n) step *= 10n
  return ((amount + step / 2n) / step) * step
}

/** What can be spent on each day until the last one, today included, without passing the limit. */
export function safePerDay(left: bigint, today: string, last: string): bigint {
  return left <= 0n || last < today ? 0n : left / BigInt(daysBetween(today, last) + 1)
}

export interface Bill {
  id: string
  title: string
  on: string
  /** What it costs the user: their own part. */
  amount: bigint
  currency: string
  to: string
  groupName: string | null
  categoryId: string
}

/** Every date of a rhythm between two days. "next" is one of its dates. */
export function occurrences(next: string, startOn: string, frequency: 'weekly' | 'monthly', to: string, endOn: string | null): string[] {
  const last = endOn && endOn < to ? endOn : to
  const dates: string[] = []
  // Counted from the start, so that the 31st stays the last day of shorter months.
  for (let count = 0; dates.length < 60; count++) {
    const date = frequency === 'weekly' ? addDays(startOn, 7 * count) : sameDay(startOn, count)
    if (date > last) break
    if (date >= next) dates.push(date)
  }
  return dates
}

function sameDay(date: string, months: number): string {
  const month = addMonths(monthOf(date), months)
  const wanted = addDays(month, Number(date.slice(8)) - 1)
  const last = lastDayOf(month)
  return wanted > last ? last : wanted
}

export interface CategoryChange {
  categoryId: string
  now: bigint
  before: bigint
  /** Above zero: more than before. */
  difference: bigint
}

/**
 * How this month differs from the one before. A month that is not over is compared with the same
 * days of the last one. Small changes are left out.
 */
export function compareMonths(rows: readonly DaySpending[], month: string, today: string, currency: string): { now: bigint; before: bigint; changes: CategoryChange[] } {
  const previous = addMonths(month, -1)
  const isRunning = month === monthOf(today)
  const until = isRunning ? today : lastDayOf(month)
  const lastBefore = lastDayOf(previous)
  const sameDayBefore = isRunning ? addDays(previous, daysBetween(month, today)) : lastBefore
  const untilBefore = sameDayBefore < lastBefore ? sameDayBefore : lastBefore

  const mine = rows.filter((row) => row.currency === currency)
  const now = between(mine, currency, month, until)
  const before = between(mine, currency, previous, untilBefore)
  const changes = [...new Set(mine.map((row) => row.categoryId))]
    .map((categoryId) => {
      const its = mine.filter((row) => row.categoryId === categoryId)
      const a = between(its, currency, month, until)
      const b = between(its, currency, previous, untilBefore)
      return { categoryId, now: a, before: b, difference: a - b }
    })
    .filter(({ difference, before: b }) => {
      const size = difference < 0n ? -difference : difference
      // At least 5% of all spending, and a tenth of the category itself.
      return size > 0n && size * 20n >= (now > before ? now : before) && size * 10n >= b
    })
    .sort((a, b) => compareSize(b.difference, a.difference) || (a.categoryId < b.categoryId ? -1 : 1))
    .slice(0, 3)
  return { now, before, changes }
}

function compareSize(a: bigint, b: bigint): number {
  const size = (value: bigint) => (value < 0n ? -value : value)
  return size(a) < size(b) ? -1 : size(a) > size(b) ? 1 : 0
}

/**
 * The shade of each day: 0 for nothing, then 1 to 4. A day is compared with how much was spent on
 * the other days and not with the highest amount, because after the rent all others would look the same.
 */
export function heatLevels(days: readonly DayTotal[]): number[] {
  const amounts = days.map((day) => day.amount).filter((amount) => amount > 0n)
  return days.map(({ amount }) => (amount <= 0n ? 0 : Math.ceil((4 * amounts.filter((other) => other <= amount).length) / amounts.length)))
}
