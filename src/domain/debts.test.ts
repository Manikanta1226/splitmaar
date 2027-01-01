import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { group } from './arbitraries'
import { netBalances, type ExpenseRecord, type Transfer } from './balances'
import { directPayments, pairwiseDebts, simplifyDebts } from './debts'

const pay = (fromMemberId: string, toMemberId: string, amount: bigint): Transfer => ({ fromMemberId, toMemberId, amount })
const rows = (amounts: Record<string, bigint>) => Object.entries(amounts).map(([memberId, amount]) => ({ memberId, amount }))
const expense = (paid: Record<string, bigint>, owed: Record<string, bigint>): ExpenseRecord => ({ payers: rows(paid), splits: rows(owed) })
const simplify = (balances: Record<string, bigint>) => simplifyDebts(new Map(Object.entries(balances)))

/** What each member's balance would be if only these debts existed. */
const impliedBalances = (ids: string[], debts: Transfer[]) =>
  netBalances(ids, [], debts.map(({ fromMemberId, toMemberId, amount }) => pay(toMemberId, fromMemberId, amount)))

describe('simplifyDebts', () => {
  it('matches the largest debtor with the largest creditor', () => {
    expect(simplify({ a: 500n, b: 300n, c: -600n, d: -200n })).toEqual([pay('c', 'a', 500n), pay('d', 'b', 200n), pay('c', 'b', 100n)])
  })

  it('turns a chain of debts into one payment', () => {
    // a owes b 100 and b owes c 100, so b is even.
    const chain = [expense({ b: 100n }, { a: 100n }), expense({ c: 100n }, { b: 100n })]
    expect(pairwiseDebts(chain, [])).toHaveLength(2)
    expect(simplifyDebts(netBalances(['a', 'b', 'c'], chain, []))).toEqual([pay('a', 'c', 100n)])
  })

  it('breaks ties by member id, whatever the input order', () => {
    const expected = [pay('c', 'a', 100n), pay('d', 'b', 100n)]
    expect(simplify({ a: 100n, b: 100n, c: -100n, d: -100n })).toEqual(expected)
    expect(simplify({ d: -100n, b: 100n, c: -100n, a: 100n })).toEqual(expected)
  })

  it('has nothing to do when everyone is even', () => {
    expect(simplify({ a: 0n, b: 0n })).toEqual([])
    expect(simplify({})).toEqual([])
  })

  it('refuses balances that do not add up to zero', () => {
    expect(() => simplify({ a: 100n, b: -99n })).toThrow(/zero/)
  })

  it('keeps every net balance, with fewer payments than people', async () => {
    await fc.assert(
      fc.property(group, ({ ids, expenses, settlements }) => {
        const balances = netBalances(ids, expenses, settlements)
        const payments = simplifyDebts(balances)
        expect(impliedBalances(ids, payments)).toEqual(balances)
        expect(payments.length).toBeLessThan(ids.length)
        expect(payments.every((payment) => payment.amount > 0n && payment.fromMemberId !== payment.toMemberId)).toBe(true)
        // Making the suggested payments settles the group.
        const after = netBalances(ids, expenses, [...settlements, ...payments])
        expect([...after.values()].every((amount) => amount === 0n)).toBe(true)
      }),
      { numRuns: 500 },
    )
  })
})

describe('pairwiseDebts', () => {
  it('shows who owes the payer', () => {
    expect(pairwiseDebts([expense({ a: 300n }, { a: 100n, b: 100n, c: 100n })], [])).toEqual([pay('b', 'a', 100n), pay('c', 'a', 100n)])
  })

  it('cancels debts between the same two people', () => {
    const both = [expense({ a: 500n }, { b: 500n }), expense({ b: 200n }, { a: 200n })]
    expect(pairwiseDebts(both, [])).toEqual([pay('b', 'a', 300n)])
  })

  it('takes off settlements, and turns around when too much was paid', () => {
    const debt = [expense({ a: 500n }, { b: 500n })]
    expect(pairwiseDebts(debt, [pay('b', 'a', 200n)])).toEqual([pay('b', 'a', 300n)])
    expect(pairwiseDebts(debt, [pay('b', 'a', 500n)])).toEqual([])
    expect(pairwiseDebts(debt, [pay('b', 'a', 600n)])).toEqual([pay('a', 'b', 100n)])
  })

  it('divides an expense with several payers without rounding', () => {
    // a paid 70 and b paid 30 for c and d, who owe 50 each.
    expect(pairwiseDebts([expense({ a: 70n, b: 30n }, { c: 50n, d: 50n })], [])).toEqual([
      pay('c', 'a', 50n),
      pay('d', 'a', 20n),
      pay('d', 'b', 30n),
    ])
  })

  it('adds up to the same net balances as the records', async () => {
    await fc.assert(
      fc.property(group, ({ ids, expenses, settlements }) => {
        const debts = pairwiseDebts(expenses, settlements)
        expect(impliedBalances(ids, debts)).toEqual(netBalances(ids, expenses, settlements))
        const pairs = debts.map((debt) => [debt.fromMemberId, debt.toMemberId].sort().join())
        expect(new Set(pairs).size).toBe(pairs.length)
        expect(debts.every((debt) => debt.amount > 0n)).toBe(true)
      }),
      { numRuns: 500 },
    )
  })
})

describe('directPayments', () => {
  it('leaves ordinary debts alone, chains included', () => {
    const debts = [pay('a', 'b', 100n), pay('b', 'c', 100n), pay('d', 'a', 50n)]
    expect(directPayments(debts, [])).toEqual(debts)
  })

  it('takes off the circle that is left after a simplified payment', () => {
    // a owes b, and b owes c. With "Simplify debts" on, a paid c.
    const chain = [expense({ b: 100n }, { a: 100n }), expense({ c: 100n }, { b: 100n })]
    const debts = pairwiseDebts(chain, [pay('a', 'c', 100n)])
    expect(debts).toHaveLength(3)
    expect(directPayments(debts, [])).toEqual([])
  })

  it('keeps what is left of a circle', () => {
    expect(directPayments([pay('a', 'b', 100n), pay('b', 'c', 70n), pay('c', 'a', 30n)], [])).toEqual([pay('a', 'b', 70n), pay('b', 'c', 40n)])
  })

  it('goes around someone who left', () => {
    // x was even: owed 100 by c and d together, and owing 100 to a and b.
    const debts = [pay('c', 'x', 60n), pay('d', 'x', 40n), pay('x', 'a', 50n), pay('x', 'b', 50n), pay('a', 'c', 20n)]
    expect(directPayments(debts, ['x'])).toEqual([pay('c', 'a', 30n), pay('c', 'b', 10n), pay('d', 'b', 40n)])
  })

  it('still answers while the debts are older than the list of members', () => {
    expect(directPayments([pay('a', 'x', 100n)], ['x'])).toEqual([pay('a', 'x', 100n)])
  })

  it('keeps every net balance, asks nobody who left, and asks nothing once everyone is even', async () => {
    await fc.assert(
      fc.property(group, fc.integer({ min: 0, max: 3 }), ({ ids, expenses, settlements }, leaving) => {
        // The first few settle up with the last person, and then leave.
        const former = ids.slice(0, Math.min(leaving, ids.length - 1))
        const before = netBalances(ids, expenses, settlements)
        const settled = former.flatMap((id) => {
          const amount = before.get(id)!
          return amount === 0n ? [] : [amount < 0n ? pay(id, ids.at(-1)!, -amount) : pay(ids.at(-1)!, id, amount)]
        })
        const all = [...settlements, ...settled]
        const balances = netBalances(ids, expenses, all)
        const payments = directPayments(pairwiseDebts(expenses, all), former)

        expect(impliedBalances(ids, payments)).toEqual(balances)
        expect(payments.every((row) => row.amount > 0n && !former.includes(row.fromMemberId) && !former.includes(row.toMemberId))).toBe(true)

        // Pay everyone the simplified way. No debt between pairs may stay behind.
        const paidOff = [...all, ...simplifyDebts(balances)]
        expect(directPayments(pairwiseDebts(expenses, paidOff), former)).toEqual([])
      }),
      { numRuns: 500 },
    )
  })
})
