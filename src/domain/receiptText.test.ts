import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { readReceipt } from './receiptText'

const today = '2026-12-31'

describe('readReceipt', () => {
  it('reads a restaurant bill', () => {
    const text = `
SAGAR RATNA
12 MG Road, Bengaluru 560001
GSTIN: 29ABCDE1234F1Z5
TAX INVOICE
Bill No: 4521   Table: 7
Date: 28/12/2026  Time: 20:14
Item            Qty  Rate   Amount
Masala Dosa       2  120.00  240.00
Filter Coffee     3   45.00  135.00
Paneer Butter Masala 1 280.00 280.00
Sub Total                    655.00
CGST 2.5%                     16.38
SGST 2.5%                     16.38
Round Off                      0.24
Grand Total              Rs. 688.00
Thank you visit again
`
    expect(readReceipt(text, today)).toEqual({
      shop: 'Sagar Ratna', date: '2026-12-28', total: 68_800n,
      items: [{ name: 'Masala Dosa', amount: 24_000n }, { name: 'Filter Coffee', amount: 13_500n }, { name: 'Paneer Butter Masala', amount: 28_000n }],
    })
  })

  it('reads a supermarket bill', () => {
    const text = `
Avenue Supermarts Ltd
DMART
Dt 30-12-26 18:22
1 Tata Salt 1kg 28.00
2 Aashirvaad Atta 5kg 1 x 265.00 265.00
3 Amul Butter 500g 285.00
Total Items : 3
Total Savings 42.00
Net Amount 1,578.00
Cash 2,000.00
Change 422.00
`
    expect(readReceipt(text, today)).toMatchObject({ shop: 'Avenue Supermarts Ltd', date: '2026-12-30', total: 157_800n })
  })

  it('looks on the next line when the word stands alone', () => {
    expect(readReceipt('Cafe Mondegar\nTotal\n₹ 1,240.00\nUPI', today).total).toBe(124_000n)
  })
  it('takes the total after the taxes, not the one before', () => {
    expect(readReceipt('Total 500.00\nGST 25.00\nTotal 525.00', today).total).toBe(52_500n)
    expect(readReceipt('Sub Total 500.00\nTotal Qty 4\nTo Pay 525', today).total).toBe(52_500n)
  })
  it('without the word, takes the largest number with paise', () => {
    expect(readReceipt('Tea 20.00\nBiscuit 45.50\nOrder 99887', today).total).toBe(4_550n)
  })
  it('leaves the items out when they are more than the total', () => {
    expect(readReceipt('Idli 60.00\nVada 70.00\nTotal 100.00', today)).toMatchObject({ total: 10_000n, items: [] })
  })
  it('gives nothing for a photo without a bill', () => {
    expect(readReceipt('', today)).toEqual({ shop: '', date: null, total: null, items: [] })
    expect(readReceipt('~~ ; .. |', today)).toEqual({ shop: '', date: null, total: null, items: [] })
  })
  it('never fails, and items never exceed the total', () => {
    const line = fc.oneof(fc.string({ maxLength: 40 }), fc.tuple(fc.constantFrom('Total', 'Idli', 'Grand Total', 'Tea x2'), fc.integer({ min: 0, max: 99_999 })).map(([word, amount]) => `${word} ${amount / 100}`))
    void fc.assert(fc.property(fc.array(line, { maxLength: 15 }), (lines) => {
      const { total, items } = readReceipt(lines.join('\n'), today)
      expect(items.length === 0 || items.reduce((all, item) => all + item.amount, 0n) <= total!).toBe(true)
    }), { numRuns: 500 })
  })
})
