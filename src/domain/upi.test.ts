import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_AMOUNT, parseMoney } from './money'
import { upiLink } from './upi'

const payment = { upiId: 'asha.k-1@okhdfcbank', name: 'Asha Kumar', amount: 123_450n, note: 'Goa trip' }
const read = (link: string) => Object.fromEntries(new URL(link).searchParams)

describe('upiLink', () => {
  it('fills in payee, amount and note', () => {
    expect(upiLink(payment)).toBe('upi://pay?pa=asha.k-1@okhdfcbank&pn=Asha%20Kumar&am=1234.50&cu=INR&tn=Goa%20trip')
  })

  it.each([
    [1n, '0.01'],
    [100n, '1.00'],
    [10_005n, '100.05'],
    [MAX_AMOUNT, '1000000000.00'],
  ])('writes %s paise as %s', (amount, expected) => {
    expect(read(upiLink({ ...payment, amount })).am).toBe(expected)
  })

  it('keeps names in any language, and symbols that mean something in a link', () => {
    expect(read(upiLink({ ...payment, name: 'అశా & Co=?#' }))).toMatchObject({ pn: 'అశా & Co=?#', am: '1234.50', tn: 'Goa trip' })
  })

  it.each([
    ['Goa & Hampi: 2026!', 'Goa Hampi 2026'],
    ['గోవా', 'Splitmaar'],
    ['', 'Splitmaar'],
    ['x'.repeat(49) + ' yz', 'x'.repeat(49)],
  ])('makes the note %s safe', (note, expected) => {
    expect(read(upiLink({ ...payment, note })).tn).toBe(expected)
  })

  it('never lets a name or note change the payee or the amount', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), fc.string({ unit: 'grapheme' }), fc.bigInt(1n, MAX_AMOUNT), (name, note, amount) => {
        const link = upiLink({ ...payment, name, note, amount })
        expect(new URL(link).searchParams.getAll('pa')).toEqual([payment.upiId])
        expect(new URL(link).searchParams.getAll('am').map(parseMoney)).toEqual([amount])
        expect(read(link).pn).toBe(name)
        expect(link).not.toMatch(/[\s+]/)
      }),
      { numRuns: 500 },
    )
  })
})
