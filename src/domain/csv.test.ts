import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('writes one line for each row', () => {
    expect(toCsv([['Date', 'Amount'], ['2026-12-30', '250.50']])).toBe('\uFEFFDate,Amount\r\n2026-12-30,250.50\r\n')
  })

  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['Rice, dal', 'the "good" one', 'two\nlines', '']])).toBe('\uFEFF"Rice, dal","the ""good"" one","two\nlines",\r\n')
  })

  it('does not let a name run as a formula', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1', '-1+1', '-a', '@a', ' =1', 'a=b']])).toBe(`\uFEFF"'=HYPERLINK(""x"")",'+1,'-1+1,'-a,'@a,' =1,a=b\r\n`)
  })
  it('keeps a negative amount as a number', () => {
    expect(toCsv([['-12.50', '-3']])).toBe('\uFEFF-12.50,-3\r\n')
  })
})
