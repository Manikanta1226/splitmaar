import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { memberIds, total, validSplit } from './arbitraries'
import { draftFromSplit, newDraft, readDraft, toUsualSplit, withMethod, withUsualSplit, type SplitDraft } from './expenseDraft'
import { sum, toMoneyInput } from './money'

const read = (total: bigint | null, changes: Partial<SplitDraft>) => readDraft(total, { ...newDraft('a', ['a', 'b', 'c']), ...changes }, 'INR')
let nextId = 0
const newId = () => String(nextId++)

describe('readDraft', () => {
  it('needs only an amount for a simple expense', () => {
    const { split, payerProblem, splitProblem } = read(10_000n, {})
    expect(split).toEqual({
      total: 10_000n,
      method: 'equal',
      payers: [{ memberId: 'a', amount: 10_000n }],
      splits: [
        { memberId: 'a', amount: 3334n, inputValue: null },
        { memberId: 'b', amount: 3333n, inputValue: null },
        { memberId: 'c', amount: 3333n, inputValue: null },
      ],
      items: [],
    })
    expect([payerProblem, splitProblem]).toEqual([null, null])
  })

  it.each([null, 0n])('stays quiet until there is an amount: %s', (amount) => {
    expect(read(amount, {})).toEqual({ split: null, preview: new Map(), payerProblem: null, splitProblem: null })
  })

  it.each<[string, Partial<SplitDraft>]>([
    ['Choose at least one person', { included: [] }],
    ['₹40.00 left to assign', { method: 'exact', exact: { a: '60' } }],
    ['₹0.01 left to assign', { method: 'exact', exact: { a: '60', b: '39.99' } }],
    ['₹10.00 too much is assigned', { method: 'exact', exact: { a: '60', b: '50' } }],
    ['“6o” is not a number. Use a value like 250 or 250.50', { method: 'exact', exact: { a: '6o' } }],
    ['0.01% left to assign', { method: 'percentage', percentages: { a: '33.33', b: '33.33', c: '33.33' } }],
    ['20% too much is assigned', { method: 'percentage', percentages: { a: '60', b: '60' } }],
    ['Shares must be whole numbers, not “1.5”', { method: 'shares', shares: { a: '1.5' } }],
    ['Choose at least one person', { method: 'shares', shares: { a: '0', b: '' } }],
    ['Add the items on the bill and choose who had them', { method: 'itemised' }],
    ['Enter a price for Dosa', { method: 'itemised', items: [{ id: '1', name: 'Dosa', amount: '', memberIds: ['a'] }] }],
    ['₹40.00 left to assign: choose who had each item', {
      method: 'itemised',
      items: [{ id: '1', name: 'Dosa', amount: '60', memberIds: ['a'] }, { id: '2', name: 'Tea', amount: '40', memberIds: [] }],
    }],
    ['The items cost ₹5.00 more than the total', { method: 'itemised', items: [{ id: '1', name: 'Dosa', amount: '105', memberIds: ['a'] }] }],
  ])('explains: %s', (message, changes) => {
    const { split, splitProblem } = read(10_000n, changes)
    expect(split).toBeNull()
    expect(splitProblem).toBe(message)
  })

  it('previews the shares while money is still left to assign', () => {
    expect(read(10_000n, { method: 'percentage', percentages: { a: '25', b: '25' } }).preview).toEqual(new Map([['a', 2500n], ['b', 2500n]]))
  })

  it('leaves out members with an empty field, and keeps a typed zero', () => {
    expect(read(10_000n, { method: 'exact', exact: { a: '100', b: '0', c: ' ' } }).split?.splits).toEqual([
      { memberId: 'a', amount: 10_000n, inputValue: null },
      { memberId: 'b', amount: 0n, inputValue: null },
    ])
  })

  it('accepts several payers and drops those who paid nothing', () => {
    const { split, payerProblem } = read(10_000n, { severalPayers: true, paid: { a: '75.50', b: '24.50', c: '0' } })
    expect(payerProblem).toBeNull()
    expect(split?.payers).toEqual([{ memberId: 'a', amount: 7550n }, { memberId: 'b', amount: 2450n }])
  })

  it.each([
    ['Enter who paid what', {}],
    ['₹25.00 left to assign', { a: '75' }],
    ['“x” is not a number. Use a value like 250 or 250.50', { a: 'x' }],
  ])('checks several payers: %s', (message, paid) => {
    expect(read(10_000n, { severalPayers: true, paid })).toMatchObject({ split: null, payerProblem: message })
  })

  it('shares tax in proportion, names nameless items and ignores empty rows', () => {
    const { split } = read(11_000n, {
      method: 'itemised',
      items: [
        { id: '1', name: '', amount: '60', memberIds: ['a'] },
        { id: '2', name: 'Tea', amount: '40', memberIds: ['b'] },
        { id: '3', name: ' ', amount: '', memberIds: [] },
      ],
    })
    expect(split?.splits.map((row) => row.amount)).toEqual([6600n, 4400n])
    expect(split?.items.map((item) => item.name)).toEqual(['Item 1', 'Tea'])
  })
})

describe('withMethod', () => {
  it('starts with one share for each person who was included', () => {
    expect(withMethod({ ...newDraft('a', ['a', 'b']), included: ['b'] }, 'shares', newId).shares).toEqual({ b: '1' })
  })

  it('keeps what was typed before', () => {
    expect(withMethod({ ...newDraft('a', ['a', 'b']), shares: { a: '3' } }, 'shares', newId).shares).toEqual({ a: '3' })
  })

  it('starts an itemised bill with one empty row', () => {
    expect(withMethod(newDraft('a', ['a']), 'itemised', newId).items).toMatchObject([{ name: '', amount: '', memberIds: [] }])
  })
})

describe('editing a saved expense', () => {
  it('gives back exactly the same split for every method', async () => {
    const cases = memberIds.chain((ids) =>
      total.chain((amount) => fc.record({ ids: fc.constant(ids), amount: fc.constant(amount), input: validSplit(amount, ids) })),
    )
    await fc.assert(
      fc.property(cases, ({ ids, amount, input }) => {
        // Type the split into a form, save it, open it again and save once more.
        const draft: SplitDraft = { ...newDraft(ids[0]!, ids), method: input.method }
        if (input.method === 'equal') draft.included = input.memberIds
        if (input.method === 'exact') draft.exact = Object.fromEntries(input.amounts.map((row) => [row.memberId, toMoneyInput(row.amount)]))
        if (input.method === 'percentage') draft.percentages = Object.fromEntries(input.percentages.map((row) => [row.memberId, toMoneyInput(row.basisPoints)]))
        if (input.method === 'shares') draft.shares = Object.fromEntries(input.shares.map((row) => [row.memberId, String(row.count)]))
        if (input.method === 'itemised') draft.items = input.items.map((item, i) => ({ id: String(i), name: `Dish ${i}`, amount: toMoneyInput(item.amount), memberIds: item.memberIds }))

        const saved = readDraft(amount, draft, 'INR')
        expect(saved.splitProblem).toBeNull()
        expect(sum(saved.split!.splits.map((row) => row.amount))).toBe(amount)
        expect(readDraft(amount, draftFromSplit(saved.split!, newId), 'INR').split).toEqual(saved.split)
      }),
    )
  })
})

describe('the usual split of a group', () => {
  const ids = ['a', 'b', 'c']
  const start = () => newDraft('a', ids)

  it('starts a new expense with it, and gives it back', () => {
    for (const usual of [
      { method: 'shares' as const, values: { a: 2, b: 1, c: 0 } },
      { method: 'percentage' as const, values: { a: 6000, b: 3333, c: 667 } },
    ]) {
      const { split } = readDraft(10_000n, withUsualSplit(start(), usual, ids), 'INR')
      expect(split!.method).toBe(usual.method)
      expect(toUsualSplit(split!, ids)).toEqual(usual)
    }
  })

  it('is not used once someone joined or left', () => {
    const usual = { method: 'shares' as const, values: { a: 2, b: 1 } }
    expect(withUsualSplit(start(), usual, ids)).toEqual(start())
    expect(withUsualSplit(start(), { ...usual, values: { a: 1, b: 1, x: 1 } }, ids)).toEqual(start())
    expect(withUsualSplit(start(), null, ids)).toEqual(start())
  })

  it('can be equal between everyone, but not a rule for some or for fixed amounts', () => {
    const splitOf = (changes: Partial<SplitDraft>) => readDraft(10_000n, { ...start(), ...changes }, 'INR').split!
    expect(toUsualSplit(splitOf({}), ids)).toBeNull()
    expect(toUsualSplit(splitOf({ included: ['a', 'b'] }), ids)).toBeUndefined()
    expect(toUsualSplit(splitOf({ method: 'exact', exact: { a: '100' } }), ids)).toBeUndefined()
    expect(toUsualSplit(splitOf({ method: 'shares', shares: { a: '1', b: '1' } }), ['a', 'c'])).toBeUndefined()
  })
})
