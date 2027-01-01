import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv } from './csv'
import { groupNameOf, importedBalances, peopleIn, readSplitwise } from './splitwise'

const file = (...lines: string[]) => ['Date,Description,Category,Cost,Currency,Asha Rao,Bala,Chitra', '', ...lines, '', '2026-12-31,Total balance, , ,INR,1.00,2.00,-3.00'].join('\n')

describe('parseCsv', () => {
  it('reads quotes, commas and line breaks', () => {
    expect(parseCsv('a,"b, ""c""",\r\n"two\nlines",,x')).toEqual([['a', 'b, "c"', ''], ['two\nlines', '', 'x']])
    expect(parseCsv('')).toEqual([])
  })
  it('reads back whatever toCsv writes', () => {
    const cell = fc.oneof(fc.string().filter((text) => !/^\s*[=+\-@]/.test(text)), fc.constant('-12.50'))
    void fc.assert(fc.property(fc.array(fc.array(cell, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 5 }), (rows) => {
      expect(parseCsv(toCsv(rows))).toEqual(rows)
    }))
  })
})

describe('readSplitwise', () => {
  it('reads who paid and who owes from what each person gets back', () => {
    const { people, currencies, skipped } = readSplitwise(file('2026-12-01,Dinner,Dining out,900.00,INR,600.00,-300.00,-300.00'))!
    expect(people).toEqual(['Asha Rao', 'Bala', 'Chitra'])
    expect(skipped).toEqual([])
    expect(currencies).toEqual([{ currency: 'INR', payments: [], expenses: [{
      description: 'Dinner', date: '2026-12-01', amount: 90_000n, icon: 'food', isEqual: true,
      payers: [{ person: 0, amount: 90_000n }], splits: [{ person: 0, amount: 30_000n }, { person: 1, amount: 30_000n }, { person: 2, amount: 30_000n }] }] }])
  })
  it('reads an expense that the payer had no part in', () => {
    const [expense] = readSplitwise(file('2026-12-01,"Taxi, late",Taxi,100.00,INR,100.00,-100.00,0.00'))!.currencies[0]!.expenses
    expect(expense).toMatchObject({ description: 'Taxi, late', icon: 'car', payers: [{ person: 0, amount: 10_000n }], splits: [{ person: 1, amount: 10_000n }] })
  })
  it('reads a payment', () => {
    expect(readSplitwise(file('2026-12-02,Bala paid Asha R.,Payment,300.00,INR,-300.00,300.00,0.00'))!.currencies).toEqual([
      { currency: 'INR', expenses: [], payments: [{ date: '2026-12-02', from: 1, to: 0, amount: 30_000n }] }])
  })
  it('keeps currencies apart, the most used first', () => {
    const { currencies } = readSplitwise(file('2026-12-01,A,General,10,USD,5,-5,0', '2026-12-01,B,General,10,INR,5,-5,0', '2026-12-01,C,General,10,INR,5,-5,0'))!
    expect(currencies.map(({ currency, expenses }) => [currency, expenses.length])).toEqual([['INR', 2], ['USD', 1]])
  })
  it('counts the lines that make no sense, and keeps the others', () => {
    const { currencies, skipped } = readSplitwise(file(
      '2026-12-01,Fine,General,10,INR,5,-5,0', '2026-12-01,Does not add up,General,10,INR,5,-4,0', 'yesterday,No date,General,10,INR,5,-5,0',
      '2026-12-01,No amount,General,,INR,5,-5,0', '2026-12-01,Nobody owes,General,10,INR,0,0,0', '2026-12-01,More than it cost,General,4,INR,5,-5,0'))!
    expect(currencies[0]!.expenses.map((expense) => expense.description)).toEqual(['Fine'])
    expect(skipped).toEqual([4, 5, 6, 7, 8])
  })
  it('refuses another file', () => {
    expect(readSplitwise('Name,Phone\nAsha,123')).toBeNull()
    expect(readSplitwise('')).toBeNull()
  })
  it('keeps every balance and every total, whoever paid', () => {
    const cents = fc.bigInt(0n, 100_000n)
    void fc.assert(fc.property(fc.array(fc.record({ paid: fc.tuple(cents, cents, cents), weights: fc.tuple(cents, cents, cents) }), { minLength: 1, maxLength: 5 }), (bills) => {
      const text = (amount: bigint) => `${amount < 0n ? '-' : ''}${(amount < 0n ? -amount : amount) / 100n}.${String((amount < 0n ? -amount : amount) % 100n).padStart(2, '0')}`
      const lines = bills.flatMap(({ paid, weights: [a, b] }) => {
        const cost = paid[0] + paid[1] + paid[2]
        const first = a < cost ? a : cost
        const second = b < cost - first ? b : cost - first
        const nets = [paid[0] - first, paid[1] - second, paid[2] - (cost - first - second)]
        return cost === 0n || nets.every((net) => net === 0n) ? [] : [{ cost, nets }]
      })
      if (lines.length === 0) return
      const { currencies, skipped } = readSplitwise(file(...lines.map(({ cost, nets }) => `2026-12-01,X,General,${text(cost)},INR,${nets.map(text).join(',')}`)))!
      expect(skipped).toEqual([])
      for (const [index, expense] of currencies[0]!.expenses.entries()) {
        const total = (parts: { amount: bigint }[]) => parts.reduce((all, part) => all + part.amount, 0n)
        expect([total(expense.payers), total(expense.splits)]).toEqual([lines[index]!.cost, lines[index]!.cost])
        const amountOf = (parts: { person: number; amount: bigint }[], person: number) => parts.find((part) => part.person === person)?.amount ?? 0n
        expect([0, 1, 2].map((person) => amountOf(expense.payers, person) - amountOf(expense.splits, person))).toEqual(lines[index]!.nets)
      }
    }))
  })
})

describe('what the import shows before it starts', () => {
  const [records] = readSplitwise(file(
    '2026-12-01,Dinner,Dining out,900.00,INR,600.00,-300.00,-300.00',
    '2026-12-02,Bala paid Asha,Payment,100.00,INR,-100.00,100.00,0.00',
  ))!.currencies
  it('has the same balances as the file', () => expect(importedBalances(records!, 3)).toEqual([50_000n, -20_000n, -30_000n]))
  it('knows who takes part', () => {
    expect([...peopleIn(records!)].sort()).toEqual([0, 1, 2])
    const [payment] = readSplitwise(file('2026-12-02,Bala paid Chitra,Payment,100.00,INR,0.00,100.00,-100.00'))!.currencies
    expect([...peopleIn(payment!)].sort()).toEqual([1, 2])
  })
  it.each([
    ['goa-trip_2026-12-31_export.csv', 'Goa trip'],
    ['flat-402_2026-12-31_export (1).csv', 'Flat 402'],
    ['Office lunch.csv', 'Office lunch'],
    ['splitmaar-goa.csv', 'Splitmaar goa'],
    ['export.csv', ''],
    ['.csv', ''],
  ])('takes the name of the group from %s', (fileName, name) => expect(groupNameOf(fileName)).toBe(name))
})
