import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { group as randomGroup } from './arbitraries'
import { netBalances } from './balances'
import { directPayments, pairwiseDebts, simplifyDebts } from './debts'
import { friendsOf, isOpen, openGroupsIn, type Circle, type CircleMember } from './friends'

const member = (id: string, name: string, balance: bigint, userId: string | null = name, extra: Partial<CircleMember> = {}): CircleMember =>
  ({ id, name, balance, userId, avatar: null, upiId: null, hasLeft: false, ...extra })
const circle = (groupId: string, members: CircleMember[], extra: Partial<Circle> = {}): Circle =>
  ({ groupId, groupName: groupId, type: 'trip', currency: 'INR', simplifyDebts: true, isArchived: false, myId: members[0]!.id, members, debts: [], ...extra })

describe('friendsOf', () => {
  it('adds up one friend over several groups', () => {
    const [bala, chitra] = friendsOf([
      circle('Goa', [member('a1', 'Asha', 300n), member('b1', 'Bala', -500n), member('c1', 'Chitra', 200n)]),
      circle('Flat', [member('a2', 'Asha', -100n), member('b2', 'Bala', 100n)]),
    ])
    expect(bala).toMatchObject({ key: 'Bala', totals: [{ currency: 'INR', amount: 200n }], groups: [{ groupId: 'Goa', friendId: 'b1', myId: 'a1', amount: 300n }, { groupId: 'Flat', friendId: 'b2', myId: 'a2', amount: -100n }] })
    expect(chitra).toMatchObject({ key: 'Chitra', totals: [], groups: [{ amount: 0n }] })
  })
  it('never adds two currencies', () => {
    const [bala] = friendsOf([
      circle('Goa', [member('a1', 'Asha', 300n), member('b1', 'Bala', -300n)]),
      circle('Bali', [member('a2', 'Asha', 300n), member('b2', 'Bala', -300n)], { currency: 'USD' }),
    ])
    expect(bala!.totals).toEqual([{ currency: 'INR', amount: 300n }, { currency: 'USD', amount: 300n }])
  })
  it('follows each group: with simplifying off, the user owes who paid for them', () => {
    const members = [member('a1', 'Asha', -100n), member('b1', 'Bala', 0n), member('c1', 'Chitra', 100n)]
    const debts = [{ fromMemberId: 'a1', toMemberId: 'b1', amount: 100n }, { fromMemberId: 'b1', toMemberId: 'c1', amount: 100n }]
    const amounts = (simplify: boolean) => Object.fromEntries(friendsOf([circle('Goa', members, { simplifyDebts: simplify, debts })]).map((friend) => [friend.name, friend.groups[0]!.amount]))
    expect(amounts(false)).toEqual({ Bala: -100n, Chitra: 0n })
    expect(amounts(true)).toEqual({ Bala: 0n, Chitra: -100n })
  })
  it('keeps guests apart, and leaves out people who left', () => {
    const friends = friendsOf([
      circle('Goa', [member('a1', 'Asha', 0n), member('r1', 'Ravi', 0n, null), member('d1', 'Dev', 0n, 'Dev', { hasLeft: true })]),
      circle('Flat', [member('a2', 'Asha', 0n), member('r2', 'Ravi', 0n, null)]),
    ])
    expect(friends.map(({ key, isGuest }) => [key, isGuest])).toEqual([['r1', true], ['r2', true]])
  })
  it('is open while a group is, also when two groups cancel out', () => {
    const [bala] = friendsOf([
      circle('Goa', [member('a1', 'Asha', 100n), member('b1', 'Bala', -100n)]),
      circle('Flat', [member('a2', 'Asha', -100n), member('b2', 'Bala', 100n)]),
      circle('Old', [member('a3', 'Asha', -50n), member('b3', 'Bala', 50n)], { isArchived: true }),
    ])
    expect(isOpen(bala!)).toBe(true)
    expect(openGroupsIn(bala!, 'INR').map((row) => row.groupId)).toEqual(['Goa', 'Flat'])
    expect(openGroupsIn(bala!, 'USD')).toEqual([])
  })
  it('puts friends with something open first, then by name', () => {
    const friends = friendsOf([circle('Goa', [member('a1', 'Asha', 100n), member('d1', 'Dev', 0n), member('b1', 'Bala', 0n), member('z1', 'Zoya', -100n)])])
    expect(friends.map((friend) => friend.name)).toEqual(['Zoya', 'Bala', 'Dev'])
  })
  it('gives each person exactly what the group screen says', () => {
    void fc.assert(fc.property(randomGroup, fc.boolean(), ({ ids, expenses, settlements }, simplify) => {
      const balances = netBalances(ids, expenses, settlements)
      const debts = pairwiseDebts(expenses, settlements)
      const payments = simplify ? simplifyDebts(balances) : directPayments(debts, [])
      const members = ids.map((id) => member(id, id, balances.get(id)!))
      const friends = friendsOf([circle('Goa', members, { simplifyDebts: simplify, debts })])
      const mine = payments.reduce((all, row) => (row.toMemberId === ids[0] ? all + row.amount : row.fromMemberId === ids[0] ? all - row.amount : all), 0n)
      expect(friends.reduce((all, friend) => all + friend.groups[0]!.amount, 0n)).toBe(mine)
      expect(mine).toBe(balances.get(ids[0]!))
    }))
  })
})
