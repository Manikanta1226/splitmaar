import { describe, expect, it } from 'vitest'
import { activityLink, activityText } from './activityText'

const names: Record<string, string> = { a: 'Asha', b: 'Bala', r: 'Ravi' }
const text = (actorId: string, action: string, summary: Record<string, unknown> = {}, entityId: string | null = null) =>
  activityText({ actorId, action, entityId, summary }, { currency: 'INR', myId: 'a', nameOf: (id) => names[id]! })

describe('activityText', () => {
  it.each([
    ['You created the group', text('a', 'group_created')],
    ['Bala joined', text('b', 'member_joined', {}, 'b')],
    ['Bala left', text('b', 'member_left', {}, 'b')],
    ['Bala removed you', text('b', 'member_removed', {}, 'a')],
    ['You added Ravi as a guest', text('a', 'guest_added', {}, 'r')],
    ["Bala joined and took over a guest's place", text('b', 'guest_claimed', {}, 'b')],
    ['Bala added “Dinner” (₹1,23,456.00)', text('b', 'expense_added', { description: 'Dinner', amount: 12_345_600 }, 'e')],
    ['You deleted “Dinner” (₹100.00)', text('a', 'expense_deleted', { description: 'Dinner', amount: 10_000 }, 'e')],
    ['Bala commented on “Dinner”', text('b', 'comment_added', { description: 'Dinner' }, 'e')],
    ['You paid Bala ₹300.00 by UPI', text('a', 'settlement_added', { from: 'a', to: 'b', amount: 30_000, method: 'upi' }, 's')],
    ['Bala paid you ₹300.00 in cash', text('b', 'settlement_added', { from: 'b', to: 'a', amount: 30_000, method: 'cash' }, 's')],
    ['You received ₹300.00 from Bala by bank transfer', text('a', 'settlement_added', { from: 'b', to: 'a', amount: 30_000, method: 'bank' }, 's')],
    ['Bala recorded that Ravi paid you ₹300.00', text('b', 'settlement_added', { from: 'r', to: 'a', amount: 30_000, method: 'other' }, 's')],
    ['Bala deleted a payment of ₹300.00 from you to Ravi', text('b', 'settlement_deleted', { from: 'a', to: 'r', amount: 30_000, method: 'upi' }, 's')],
    ['You renamed the group to “Goa”, archived the group', text('a', 'group_updated', { name: 'Goa', archived: true })],
    ['You turned off simplified debts', text('a', 'group_updated', { simplify_debts: false })],
    ['You brought the group back', text('a', 'group_updated', { archived: false })],
    ['You brought back “Dinner” (₹100.00)', text('a', 'expense_restored', { description: 'Dinner', amount: 10_000 }, 'e')],
    ['Bala brought back a payment of ₹300.00 from you to Ravi', text('b', 'settlement_restored', { from: 'a', to: 'r', amount: 30_000 }, 's')],
    ['Bala imported 214 records', text('b', 'expenses_imported', { count: 214 })],
    ['You imported 1 record', text('a', 'expenses_imported', { count: 1 })],
    ['Bala made “Rent” repeat every month', text('b', 'repeat_started', { description: 'Rent', amount: 10_000, frequency: 'monthly' }, 'e')],
    ['You made “Milk” repeat every week', text('a', 'repeat_started', { description: 'Milk', amount: 10_000, frequency: 'weekly' }, 'e')],
    ['You stopped repeating “Rent”', text('a', 'repeat_stopped', { description: 'Rent' }, 'e')],
    ['“Rent” was added by itself (₹100.00)', text('b', 'expense_added', { description: 'Rent', amount: 10_000, repeats: true }, 'e')],
    ['Bala asked you to settle up', text('b', 'reminder_sent', {}, 'a')],
    ['You asked Bala to settle up', text('a', 'reminder_sent', {}, 'b')],
    ['Bala set the budget to ₹5,000.00', text('b', 'group_updated', { budget: 500_000 })],
    ['You removed the budget', text('a', 'group_updated', { budget: null })],
    ['You changed the usual split', text('a', 'group_updated', { usual_split: true })],
    ['Bala removed the usual split', text('b', 'group_updated', { usual_split: false })],
  ])('%s', (expected, actual) => expect(actual).toBe(expected))

  it('says what changed in an expense, once each', () => {
    const summary = {
      description: 'Lunch', amount: 12_000, old_description: 'Dinner', old_amount: 10_000,
      changed: ['amount', 'description', 'method', 'payers', 'spent_on', 'splits'],
    }
    expect(text('b', 'expense_edited', summary)).toBe(
      'Bala edited “Lunch”: name from “Dinner”, amount from ₹100.00 to ₹120.00, the split, who paid, date',
    )
  })

  it('says nothing about an amount that stayed the same', () => {
    const summary = { description: 'Dinner', amount: 10_000, old_description: 'Dinner', old_amount: 10_000, changed: ['receipt'] }
    expect(text('a', 'expense_edited', summary)).toBe('You edited “Dinner”: the receipt')
  })
})

describe('activityLink', () => {
  const link = (action: string) => activityLink({ actorId: 'b', action, entityId: 'e1', summary: {} }, 'g1')

  it.each(['expense_added', 'expense_edited', 'expense_restored', 'comment_added', 'repeat_started', 'repeat_stopped'])('%s opens the expense', (action) => {
    expect(link(action)).toBe('/groups/g1/expenses/e1')
  })
  it.each(['settlement_added', 'settlement_restored', 'reminder_sent'])('%s opens the balances', (action) => {
    expect(link(action)).toBe('/groups/g1?tab=balances')
  })
  it('an import opens the group', () => expect(link('expenses_imported')).toBe('/groups/g1'))
  it.each(['expense_deleted', 'settlement_deleted', 'member_joined', 'group_updated'])('%s leads nowhere', (action) => {
    expect(link(action)).toBeUndefined()
  })
})
