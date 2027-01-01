/** The calendar date on this device, as YYYY-MM-DD. */
export function localDate(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const parts = (date: string) => date.split('-').map(Number) as [number, number, number]

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** "2026-12-30" becomes "30 Dec 2026", whatever the time zone. */
export function formatDate(date: string): string {
  const [year, month, day] = parts(date)
  return dateFormat.format(new Date(year, month - 1, day))
}

const shortFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' })
/** "30 Dec", where the year is clear. */
export function formatShortDate(date: string): string {
  const [year, month, day] = parts(date)
  return shortFormat.format(new Date(year, month - 1, day))
}

/** A moment, in the time zone of this device. */
export const formatTime = (timestamp: string): string => timeFormat.format(new Date(timestamp))

/** A negative count goes back. */
export function addDays(date: string, count: number): string {
  const [year, month, day] = parts(date)
  return localDate(new Date(year, month - 1, day + count))
}

/** How many days "to" is after "from". Counted in UTC, where every day has 24 hours. */
export function daysBetween(from: string, to: string): number {
  const day = (date: string) => { const [year, month, number] = parts(date); return Date.UTC(year, month - 1, number) / 86_400_000 }
  return day(to) - day(from)
}

/** False for 31 February, and for years that the database refuses. */
export function isRealDate(date: string): boolean {
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return false
  const [year, month, day] = parts(date)
  return localDate(new Date(year, month - 1, day)) === date
}

/** "dec" and "December" are 12. An unknown name gives 0, which is in no real date. */
export const monthNumber = (name: string): number =>
  ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(name.slice(0, 3).toLowerCase()) + 1

// Months are written as their first day, "2026-12-01", like the database returns them.

export const monthOf = (date: string): string => `${date.slice(0, 7)}-01`

/** A negative count goes back. */
export function addMonths(month: string, count: number): string {
  const [year, number] = parts(month)
  return localDate(new Date(year, number - 1 + count, 1))
}

export function lastDayOf(month: string): string {
  const [year, number] = parts(month)
  return localDate(new Date(year, number, 0))
}

const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' })
const shortMonthFormat = new Intl.DateTimeFormat('en-IN', { month: 'short' })

/** "December 2026" */
export function formatMonth(month: string): string {
  const [year, number] = parts(month)
  return monthFormat.format(new Date(year, number - 1, 1))
}

/** "Dec" */
export function formatShortMonth(month: string): string {
  const [year, number] = parts(month)
  return shortMonthFormat.format(new Date(year, number - 1, 1))
}

const weekdayFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

/** "Today", "Yesterday", "Tomorrow", "Mon, 14 Dec", or "14 Dec 2025" in another year. */
export function formatDay(date: string, today: string = localDate()): string {
  const [year, month, day] = parts(today)
  if (date === today) return 'Today'
  if (date === localDate(new Date(year, month - 1, day - 1))) return 'Yesterday'
  if (date === localDate(new Date(year, month - 1, day + 1))) return 'Tomorrow'
  if (!date.startsWith(`${year}-`)) return formatDate(date)
  const [, itsMonth, itsDay] = parts(date)
  return weekdayFormat.format(new Date(year, itsMonth - 1, itsDay))
}

/** Puts rows that are already in order of date under one heading for each day. */
export function groupByDay<Row extends { spentOn: string }>(rows: readonly Row[]): { date: string; rows: Row[] }[] {
  const days: { date: string; rows: Row[] }[] = []
  for (const row of rows) {
    const last = days.at(-1)
    if (last?.date === row.spentOn) last.rows.push(row)
    else days.push({ date: row.spentOn, rows: [row] })
  }
  return days
}
