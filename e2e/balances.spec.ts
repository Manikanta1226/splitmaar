import { expect, test } from '@playwright/test'
import * as fc from 'fast-check'
import { randomUUID } from 'node:crypto'
import { expense, settlement } from '../src/domain/arbitraries'
import { netBalances } from '../src/domain/balances'
import { pairwiseDebts } from '../src/domain/debts'
import { type Share, sum } from '../src/domain/money'
import { apiGroup, apiUser } from './helpers'

const toRows = (shares: Share[]) => shares.map((row) => ({ member_id: row.memberId, amount: Number(row.amount) }))

test('the database and the app work out the same balances and debts', async ({ request }) => {
  const asha = await apiUser(request, 'Asha')
  const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const myBalances: Record<string, number> = {}

  // Random groups of two to six people. A failure prints what was in the group.
  for (let guests = 1; guests <= 5; guests++) {
    const group = await apiGroup(asha, [], Array.from({ length: guests }, (_, index) => `Guest ${index}`))
    const ids = Object.values(group.members)
    const [records] = await fc.sample(
      fc.record({
        expenses: fc.array(expense(ids), { minLength: 4, maxLength: 8 }),
        settlements: fc.array(settlement(ids), { minLength: 3, maxLength: 5 }),
      }),
      { numRuns: 1 },
    )
    const expenses = records!.expenses.map((row) => ({ ...row, id: randomUUID() }))
    const settlements = records!.settlements.map((row) => ({ ...row, id: randomUUID() }))
    const saved = await Promise.all([
      ...expenses.map((row) =>
        asha.rpc('save_group_expense', {
          p_id: row.id, p_group_id: group.id, p_description: 'Dinner', p_amount: Number(sum(row.payers.map((payer) => payer.amount))),
          p_spent_on: '2026-12-01', p_category_id: category.id, p_split_method: 'exact', p_payers: toRows(row.payers), p_splits: toRows(row.splits),
        }),
      ),
      ...settlements.map((row) =>
        asha.rpc('record_settlement', {
          p_id: row.id, p_group_id: group.id, p_from_member_id: row.fromMemberId, p_to_member_id: row.toMemberId, p_amount: Number(row.amount),
          p_method: 'cash', p_settled_on: '2026-12-01',
        }),
      ),
    ])
    // The first of each is deleted again, and must not count.
    saved.push(await asha.rpc('delete_expense', { p_id: expenses.shift()!.id, p_version: 1 }))
    saved.push(await asha.rpc('delete_settlement', { p_id: settlements.shift()!.id }))
    expect(saved.every((response) => response.ok())).toBe(true)

    const expected = netBalances(ids, expenses, settlements)
    const about = JSON.stringify({ expenses, settlements }, (_, value) => (typeof value === 'bigint' ? String(value) : value))
    const balances: { member_id: string; balance: number }[] = await (await asha.rpc('group_balances', { p_group_id: group.id })).json()
    expect(Object.fromEntries(balances.map((row) => [row.member_id, row.balance])), about).toEqual(
      Object.fromEntries([...expected].map(([id, amount]) => [id, Number(amount)])),
    )
    const debts = await (await asha.rpc('group_debts', { p_group_id: group.id })).json()
    expect(debts, about).toEqual(
      pairwiseDebts(expenses, settlements).map((row) => ({ from_member_id: row.fromMemberId, to_member_id: row.toMemberId, amount: Number(row.amount) })),
    )
    myBalances[group.id] = Number(expected.get(group.members.Asha!))
  }

  const groups: { id: string; balance: number }[] = await (await asha.rpc('my_groups', {})).json()
  expect(Object.fromEntries(groups.map((row) => [row.id, row.balance]))).toEqual(myBalances)
})
