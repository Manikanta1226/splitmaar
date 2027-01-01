import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ME, placesFor, readQuickText, type QuickEntry } from './quickAdd'

const today = '2026-12-31' // a Thursday
const context = {
  today,
  names: ['Bala', 'Chitra Rao', 'Asha Rao', 'Asha Iyer', 'Ravi'],
  groups: [{ id: 'g1', name: 'Goa trip' }, { id: 'g2', name: 'Flat 12' }, { id: 'g3', name: 'Goa' }],
}
const read = (text: string) => readQuickText(text, context)
/** Only what is not the usual. */
const short = (text: string) => {
  const entry = read(text)
  return Object.fromEntries(Object.entries(entry).filter(([key, value]) => !(value === null || (key === 'date' && value === today) || (Array.isArray(value) && value.length === 0))))
}

describe('one line', () => {
  it.each<[string, Partial<QuickEntry>]>([
    ['Dinner 1200 with Bala yesterday', { amount: 120_000n, description: 'Dinner', people: [ME, 'Bala'], date: '2026-12-30' }],
    ['1200 dinner', { amount: 120_000n, description: 'Dinner' }],
    ['uber ₹349.50', { amount: 34_950n, currency: 'INR', description: 'Uber' }],
    ['paid 500 for petrol', { amount: 50_000n, description: 'Petrol' }],
    ['Rs. 1,23,456 sofa', { amount: 12_345_600n, currency: 'INR', description: 'Sofa' }],
    ['rent 20k on 1 dec', { amount: 2_000_000n, description: 'Rent', date: '2026-12-01' }],
    ['deposit 1.5 lakh', { amount: 15_000_000n, description: 'Deposit' }],
    ['3 coffees 450', { amount: 45_000n, description: '3 coffees' }],
    ['iPhone 15 cover 499', { amount: 49_900n, description: 'IPhone 15 cover' }],
    ['Lunch $25', { amount: 2_500n, currency: 'USD', description: 'Lunch' }],
    ['25 usd lunch', { amount: 2_500n, currency: 'USD', description: 'Lunch' }],
    ['milk 60/-', { amount: 6_000n, currency: 'INR', description: 'Milk' }],
    ['1/2 kg paneer 240', { amount: 24_000n, description: '1/2 kg paneer' }],
    ['Groceries at DMart 2,340', { amount: 234_000n, description: 'Groceries at DMart' }],
  ])('%s', (text, expected) => {
    expect(short(text)).toEqual(expected)
  })

  it.each<[string, Partial<QuickEntry>]>([
    ['Bala paid 800 for petrol in Goa trip', { amount: 80_000n, description: 'Petrol', payer: 'Bala', groupId: 'g1' }],
    ['Wi-Fi 999 paid by chitra', { amount: 99_900n, description: 'Wi-Fi', payer: 'Chitra Rao' }],
    ['I paid 300 for tea', { amount: 30_000n, description: 'Tea', payer: ME }],
    ['Pizza 900 with Bala, Chitra and Ravi', { amount: 90_000n, description: 'Pizza', people: [ME, 'Bala', 'Chitra Rao', 'Ravi'] }],
    ['Pizza 900 with Bala & Ravi', { amount: 90_000n, description: 'Pizza', people: [ME, 'Bala', 'Ravi'] }],
    ['Bus ticket 450 for Ravi', { amount: 45_000n, description: 'Bus ticket', people: ['Ravi'] }],
    ['Dinner 700 with Asha Rao', { amount: 70_000n, description: 'Dinner', people: [ME, 'Asha Rao'] }],
    ['Milk 60 #flat 12', { amount: 6_000n, description: 'Milk', groupId: 'g2' }],
    ['Beer 400 in Goa', { amount: 40_000n, description: 'Beer', groupId: 'g3' }],
  ])('people and groups: %s', (text, expected) => {
    expect(short(text)).toEqual(expected)
  })

  it('leaves a name that it does not know, or that two people have, in the text', () => {
    expect(short('Lunch 300 with Meera')).toEqual({ amount: 30_000n, description: 'Lunch with Meera' })
    expect(short('Lunch 300 with Asha')).toEqual({ amount: 30_000n, description: 'Lunch with Asha' })
  })

  it.each([
    ['tea 20 today', today],
    ['tea 20 aaj', today],
    ['tea 20 kal', '2026-12-30'],
    ['tea 20 parso', '2026-12-29'],
    ['tea 20 day before yesterday', '2026-12-29'],
    ['tea 20 3 days ago', '2026-12-28'],
    ['tea 20 on monday', '2026-12-28'],
    ['tea 20 last thursday', '2026-12-24'],
    ['tea 20 on 14 Nov', '2026-11-14'],
    ['Nov 14 tea 20', '2026-11-14'],
    ['tea 20 14th november 2025', '2025-11-14'],
    ['tea 20 on 5/11', '2026-11-05'],
    ['tea 20 05-11-25', '2025-11-05'],
  ])('dates: %s', (text, date) => {
    const entry = read(text)
    expect([entry.date, entry.description, entry.amount]).toEqual([date, 'Tea', 2_000n])
  })

  it('takes a date without a year from the last one, when it would be in the future', () => {
    expect(readQuickText('tea 20 on 30 dec', { ...context, today: '2027-01-02' }).date).toBe('2026-12-30')
  })
  it('ignores a date that does not exist', () => {
    expect(read('tea 20 on 31 feb').date).toBe(today)
  })

  it.each<[string, QuickEntry['method'], string]>([
    ['Tea 20 cash', 'cash', 'Tea'],
    ['Tea 20 by gpay', 'upi', 'Tea'],
    ['Shoes 2000 by credit card', 'card', 'Shoes'],
    ['Gift card 500', null, 'Gift card'],
    ['Bank fees 118', null, 'Bank fees'],
  ])('how it was paid: %s', (text, method, description) => {
    const entry = read(text)
    expect([entry.method, entry.description]).toEqual([method, description])
  })

  it('has no amount when none was typed', () => {
    expect(read('Dinner with Bala')).toMatchObject({ amount: null, description: 'Dinner', people: [ME, 'Bala'] })
    expect(read('').amount).toBeNull()
    expect(read('flight 99999999999999').amount).toBeNull()
  })

  it('never fails, whatever is typed, and never invents an amount', () => {
    void fc.assert(fc.property(fc.string({ unit: 'grapheme', maxLength: 80 }), (text) => {
      const entry = read(text)
      expect(entry.date <= today).toBe(true)
      if (!/\d/.test(text)) expect(entry.amount).toBeNull()
    }), { numRuns: 500 })
  })

  it('reads back every amount in the ways people write them', () => {
    void fc.assert(fc.property(fc.bigInt(1n, 9_999_999n), fc.constantFrom('', '₹', 'Rs ', 'rs.'), (paise, sign) => {
      const typed = `${paise / 100n}.${String(paise % 100n).padStart(2, '0')}`
      expect(read(`Dinner ${sign}${typed} with Bala`).amount).toBe(paise)
    }))
  })
})

describe('messages from banks', () => {
  const base = { currency: null, groupId: null, people: [], payer: null, notExpense: null }
  it.each<[string, string, Partial<QuickEntry>]>([
    ['HDFC UPI', 'Sent Rs.120.00\nFrom HDFC Bank A/C *1234\nTo RAMESH KUMAR\nOn 30/12/26\nRef 536412345678\nNot You? Call 18002586161/SMS BLOCK UPI to 7308080808',
      { amount: 12_000n, description: 'Ramesh Kumar', date: '2026-12-30', method: 'upi' }],
    ['HDFC VPA', 'HDFC Bank: Rs 250.00 debited from a/c **1234 on 29-12-26 to VPA swiggy.stores@icici(UPI Ref No 636412345678). Not you? Call on 18002586161',
      { amount: 25_000n, description: 'Swiggy Stores', date: '2026-12-29', method: 'upi' }],
    ['HDFC card', 'Rs.1,499.00 spent on HDFC Bank Card x1234 at AMAZON INDIA on 2026-12-28:18:30:12. Not you? To Block Call 18002586161',
      { amount: 149_900n, description: 'Amazon India', date: '2026-12-28', method: 'card' }],
    ['ICICI', 'ICICI Bank Acct XX123 debited for Rs 450.00 on 27-Dec-26; ZOMATO LTD credited. UPI:636212345678. Call 18002662 for dispute.',
      { amount: 45_000n, description: 'Zomato', date: '2026-12-27', method: 'upi' }],
    ['ICICI card', 'INR 2,340.50 spent using ICICI Bank Card XX1000 on 26-Dec-26 on DMART READY. Avl Limit: INR 1,45,000.00. If not you, call 1800 2662',
      { amount: 234_050n, description: 'Dmart Ready', date: '2026-12-26', method: 'card' }],
    ['SBI', 'Dear UPI user A/C X1234 debited by 120.0 on date 30Dec26 trf to CHAI POINT Refno 636412345678. If not u? call 1800111109. -SBI',
      { amount: 12_000n, description: 'Chai Point', date: '2026-12-30', method: 'upi' }],
    ['Axis', 'INR 500.00 debited\nA/c no. XX1234\n30-12-26, 12:30:45\nUPI/P2M/636412345678/BLINKIT\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank',
      { amount: 50_000n, description: 'Blinkit', date: '2026-12-30', method: 'upi' }],
    ['a merchant code without a name', 'Sent Rs.40.00 from Kotak Bank AC X1234 to q123456789@ybl on 30-12-26.UPI Ref 636412345678. Not you, https://kotak.com/KBANKT/Fraud',
      { amount: 4_000n, description: '', date: '2026-12-30', method: 'upi' }],
    ['balance first', 'Avl Bal Rs 12,000.00. Your a/c XX123 is debited for Rs.75.00 on 30-12-2026 by UPI ref 6364',
      { amount: 7_500n, date: '2026-12-30', method: 'upi' }],
    ['cash machine', 'Rs.2000 withdrawn from A/C XX1234 at SBI ATM on 30-12-26. Avl Bal Rs.9,500', { amount: 200_000n, description: 'Cash withdrawal', date: '2026-12-30', method: 'cash' }],
    ['a screenshot of a UPI app', '4:12\nPaid to\nRAJU TEA STALL\n₹60\nDebited from\nXXXX1234\n30 Dec 2026, 8:15 pm\nUPI transaction ID\n636412345678',
      { amount: 6_000n, date: '2026-12-30', method: 'upi' }],
  ])('%s', (_, text, expected) => {
    expect(read(text)).toMatchObject({ ...base, ...expected })
  })

  it('knows money that came in, and leaves passwords alone', () => {
    expect(read('Dear Customer, Rs.5,000.00 credited to your A/c XX1234 on 30-12-26 from ASHA. UPI Ref 6364')).toMatchObject({ amount: null, notExpense: 'income' })
    expect(read('123456 is your OTP for txn of Rs 499 at AMAZON on card XX1234. Do not share it.')).toMatchObject({ amount: null, notExpense: 'secret' })
  })
})

describe('placesFor', () => {
  const member = (id: string, name: string, isMe = false) => ({ id, name, isMe })
  const groups = [
    { id: 'g1', members: [member('a1', 'Asha Rao', true), member('b1', 'Bala'), member('r1', 'Ravi')] },
    { id: 'g2', members: [member('a2', 'Asha Rao', true), member('b2', 'Bala')] },
  ]
  it('offers every group where all the people are', () => {
    expect(placesFor(read('Tea 20 with Bala'), groups)).toEqual([
      { groupId: 'g1', included: ['a1', 'b1'], payerId: 'a1' }, { groupId: 'g2', included: ['a2', 'b2'], payerId: 'a2' }])
    expect(placesFor(read('Tea 20 with Bala and Ravi'), groups).map((place) => place.groupId)).toEqual(['g1'])
    expect(placesFor(read('Ravi paid 20 for tea'), groups)).toEqual([{ groupId: 'g1', included: null, payerId: 'r1' }])
    expect(placesFor(read('Tea 20 with Chitra'), groups)).toEqual([])
  })
  it('keeps to the group that was named', () => {
    expect(placesFor(read('Tea 20 in Goa trip'), groups)).toEqual([{ groupId: 'g1', included: null, payerId: 'a1' }])
  })
})
