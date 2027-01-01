import { describe, expect, it } from 'vitest'
import { addDays, addMonths, daysBetween, formatDate, formatDay, formatMonth, formatShortMonth, groupByDay, isRealDate, lastDayOf, localDate, monthNumber, monthOf } from './dates'

describe('dates', () => {
  it('uses the calendar day of this device, not UTC', () => {
    expect(localDate(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05')
    expect(localDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('shows the same day that was saved', () => {
    expect(formatDate('2026-12-30')).toBe('30 Dec 2026')
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026')
  })

  it('moves between months and years', () => {
    expect(monthOf('2026-12-30')).toBe('2026-12-01')
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addMonths('2026-03-01', -5)).toBe('2025-10-01')
    expect(addMonths('2026-03-01', 0)).toBe('2026-03-01')
  })

  it('knows the last day of each month', () => {
    expect(lastDayOf('2026-02-01')).toBe('2026-02-28')
    expect(lastDayOf('2028-02-01')).toBe('2028-02-29')
    expect(lastDayOf('2026-12-01')).toBe('2026-12-31')
  })

  it('moves by days and counts them, also over a change of the clock', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31)
    expect(daysBetween('2026-12-31', '2026-12-30')).toBe(-1)
  })

  it('knows which dates are real', () => {
    expect(['2028-02-29', '2026-12-31'].every(isRealDate)).toBe(true)
    expect(['2026-02-29', '2026-13-01', '2026-1-1', '1999-01-01', 'today'].some(isRealDate)).toBe(false)
    expect([monthNumber('dec'), monthNumber('March'), monthNumber('xyz')]).toEqual([12, 3, 0])
  })

  it('names a month', () => {
    expect(formatMonth('2026-12-01')).toBe('December 2026')
    expect(formatShortMonth('2026-06-01')).toBe('Jun')
  })
})

describe('formatDay', () => {
  it.each([
    ['2027-01-01', '2027-01-01', 'Today'],
    ['2026-12-31', '2027-01-01', 'Yesterday'],
    ['2028-02-29', '2028-03-01', 'Yesterday'],
    ['2026-12-14', '2026-12-30', 'Mon, 14 Dec'],
    ['2026-12-14', '2027-01-20', '14 Dec 2026'],
    ['2026-12-31', '2026-12-30', 'Tomorrow'],
    ['2027-01-01', '2026-12-31', 'Tomorrow'],
    ['2026-12-31', '2026-12-29', 'Thu, 31 Dec'],
  ])('%s, seen on %s', (date, today, text) => {
    expect(formatDay(date, today)).toBe(text)
  })
})

it('puts rows of one day together and keeps their order', () => {
  const rows = [{ spentOn: '2026-12-02', id: 1 }, { spentOn: '2026-12-02', id: 2 }, { spentOn: '2026-12-01', id: 3 }]
  expect(groupByDay(rows)).toEqual([{ date: '2026-12-02', rows: rows.slice(0, 2) }, { date: '2026-12-01', rows: rows.slice(2) }])
  expect(groupByDay([])).toEqual([])
})
