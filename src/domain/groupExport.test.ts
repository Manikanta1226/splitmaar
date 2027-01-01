import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { memberIds, total, validSplit } from './arbitraries'
import { netBalances, type ExpenseRecord, type Transfer } from './balances'
import { toCsv } from './csv'
import { groupRows } from './groupExport'
import { splitExpense } from './split'
import { readSplitwise } from './splitwise'

const members = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bala' }]

it('writes what each person paid minus their share', () => {
  const expenses = [{
    description: 'Dinner, late', category: 'Food', spentOn: '2026-12-02', amount: 10_050n, payers: [{ memberId: 'a', amount: 10_050n }],
    splits: [{ memberId: 'a', amount: 5_025n }, { memberId: 'b', amount: 5_025n }],
  }]
  const payments = [{ fromMemberId: 'b', toMemberId: 'a', amount: 5_000n, settledOn: '2026-12-01' }]
  expect(groupRows({ currency: 'INR', members, expenses, payments })).toEqual([
    ['Date', 'Description', 'Category', 'Cost', 'Currency', 'Asha', 'Bala'],
    ['2026-12-01', 'Bala paid Asha', 'Payment', '50', 'INR', '-50', '50'],
    ['2026-12-02', 'Dinner, late', 'Food', '100.50', 'INR', '50.25', '-50.25'],
  ])
})

it('gives the same balances when the file is imported again', () => {
  const expense = fc.record({ ids: memberIds, amount: total }).chain(({ ids, amount }) => validSplit(amount, ids).map((input) => ({ ids, amount, splits: splitExpense(amount, input).shares })))
  void fc.assert(fc.property(expense, fc.bigInt(1n, 100_000n), ({ ids, amount, splits }, paid) => {
    const record: ExpenseRecord = { payers: [{ memberId: ids[0]!, amount }], splits }
    const payments: Transfer[] = ids.length > 1 ? [{ fromMemberId: ids[1]!, toMemberId: ids[0]!, amount: paid }] : []
    const before = netBalances(ids, [record], payments)

    const text = toCsv(groupRows({
      currency: 'INR', members: ids.map((id) => ({ id, name: `Name ${id}` })), payments: payments.map((row) => ({ ...row, settledOn: '2026-12-02' })),
      expenses: [{ ...record, description: 'Bill', category: 'Other', spentOn: '2026-12-01', amount }],
    }))
    const file = readSplitwise(text)!
    // What someone paid only for themselves is zero for everyone, and changes no balance.
    const isOnlyForPayer = splits.every((row) => row.amount === 0n || row.memberId === ids[0])
    expect(file.skipped).toHaveLength(isOnlyForPayer ? 1 : 0)
    const share = (rows: { person: number; amount: bigint }[]) => rows.map((row) => ({ memberId: ids[row.person]!, amount: row.amount }))
    const records = file.currencies.flatMap((row) => row.expenses).map((row) => ({ payers: share(row.payers), splits: share(row.splits) }))
    const transfers = file.currencies.flatMap((row) => row.payments).map((row) => ({ fromMemberId: ids[row.from]!, toMemberId: ids[row.to]!, amount: row.amount }))
    expect(netBalances(ids, records, transfers)).toEqual(before)
  }))
})
