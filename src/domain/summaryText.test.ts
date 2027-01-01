import { expect, it } from 'vitest'
import { requestText, summaryText } from './summaryText'

const names: Record<string, string> = { a: 'Asha', b: 'Bala', r: 'Ravi' }
const summary = { groupName: 'Goa *2026*', currency: 'INR', nameOf: (id: string) => names[id]! }

it('lists who pays whom', () => {
  const payments = [
    { fromMemberId: 'b', toMemberId: 'a', amount: 12_345_600n },
    { fromMemberId: 'r', toMemberId: 'a', amount: 50n },
  ]
  expect(summaryText({ ...summary, payments })).toBe(
    '*Goa 2026* on Splitmaar\nTo settle up:\n• Bala pays Asha ₹1,23,456.00\n• Ravi pays Asha ₹0.50',
  )
})

it('says so when there is nothing to pay', () => {
  expect(summaryText({ ...summary, payments: [] })).toBe('*Goa 2026* on Splitmaar\nEveryone is settled up.')
})

it('asks one person for money, with the UPI ID', () => {
  expect(requestText({ name: 'Bala Kumar', amount: 125_050n, currency: 'INR', groupName: 'Goa *2026*', upiId: 'asha@okbank' })).toBe(
    'Hi Bala! For “Goa 2026”, you owe me *₹1,250.50*.\nYou can pay me by UPI: asha@okbank\nSent from Splitmaar',
  )
})

it('leaves out UPI for other currencies and for people without an ID', () => {
  expect(requestText({ name: 'Bala', amount: 500n, currency: 'USD', upiId: 'asha@okbank' })).toBe('Hi Bala! For what we shared, you owe me *$5.00*.\nSent from Splitmaar')
  expect(requestText({ name: 'Bala', amount: 500n, currency: 'INR', upiId: null })).not.toContain('UPI')
})
