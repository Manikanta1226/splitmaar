import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { convert, parseRate, rateText } from './exchange'

describe('exchange', () => {
  it.each([['2.43', 2_430_000n], ['83', 83_000_000n], ['0.0054', 5_400n], ['.5', 500_000n], ['1.', 1_000_000n]])('reads the rate %s', (text, rate) => {
    expect(parseRate(text)).toBe(rate)
  })
  it.each(['', '.', '0', '0.0000001', '-2', '2,43', '1e3', '1234567', 'two'])('refuses "%s"', (text) => {
    expect(parseRate(text)).toBeNull()
  })
  it('writes a rate the way it was typed', () => {
    void fc.assert(fc.property(fc.bigInt(1n, 999_999_999_999n), (rate) => { expect(parseRate(rateText(rate))).toBe(rate) }))
    expect(rateText(2_430_000n)).toBe('2.43')
  })
  it('rounds to the nearest paisa', () => {
    expect(convert(12_000n, 2_430_000n)).toBe(29_160n)
    expect(convert(100n, 5_400n)).toBe(1n)
    expect(convert(1n, 499_999n)).toBe(0n)
    expect(convert(1n, 500_000n)).toBe(1n)
    void fc.assert(fc.property(fc.bigInt(1n, 10n ** 11n), fc.bigInt(1n, 10n ** 9n), (original, rate) => {
      const off = convert(original, rate) * 1_000_000n - original * rate
      expect(off > -500_000n && off <= 500_000n).toBe(true)
    }))
  })
})
