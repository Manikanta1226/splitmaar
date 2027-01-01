import type { Transfer } from './balances'
import { directPayments, simplifyDebts } from './debts'

// What the user and each friend owe each other in all groups. Inside each group the rules are
// the same as on its own screen, and amounts in different currencies are never added together.

export interface CircleMember {
  id: string
  /** Null for a guest. */
  userId: string | null
  name: string
  avatar: string | null
  upiId: string | null
  hasLeft: boolean
  balance: bigint
}

/** One group of the user, with everyone in it. */
export interface Circle {
  groupId: string
  groupName: string
  type: string
  currency: string
  simplifyDebts: boolean
  isArchived: boolean
  myId: string
  members: CircleMember[]
  /** Only where debts are not simplified. */
  debts: Transfer[]
}

export interface SharedGroup {
  groupId: string
  groupName: string
  type: string
  currency: string
  isArchived: boolean
  myId: string
  friendId: string
  /** Above zero: the friend owes the user. */
  amount: bigint
}

export interface Friend {
  /** The same person in several groups is one friend. A guest exists only in one group. */
  key: string
  isGuest: boolean
  name: string
  avatar: string | null
  upiId: string | null
  groups: SharedGroup[]
  /** One for each currency that is not settled. */
  totals: { currency: string; amount: bigint }[]
}

export function friendsOf(circles: readonly Circle[]): Friend[] {
  const friends = new Map<string, Friend>()
  for (const circle of circles) {
    const { myId, members, currency } = circle
    const payments = circle.simplifyDebts
      ? simplifyDebts(new Map(members.map((member) => [member.id, member.balance])))
      : directPayments(circle.debts, members.filter((member) => member.hasLeft).map((member) => member.id))

    for (const member of members) {
      if (member.id === myId || member.hasLeft) continue
      const key = member.userId ?? member.id
      const friend = friends.get(key) ?? { key, isGuest: member.userId === null, name: member.name, avatar: member.avatar, upiId: member.upiId, groups: [], totals: [] }
      friends.set(key, friend)

      const owesMe = payments.find((row) => row.fromMemberId === member.id && row.toMemberId === myId)?.amount ?? 0n
      const iOwe = payments.find((row) => row.fromMemberId === myId && row.toMemberId === member.id)?.amount ?? 0n
      const amount = owesMe - iOwe
      const { groupId, groupName, type, isArchived } = circle
      friend.groups.push({ groupId, groupName, type, currency, isArchived, myId, friendId: member.id, amount })

      const total = friend.totals.find((row) => row.currency === currency)
      if (total) total.amount += amount
      else friend.totals.push({ currency, amount })
    }
  }
  return [...friends.values()]
    .map((friend) => ({ ...friend, totals: friend.totals.filter((row) => row.amount !== 0n) }))
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || a.name.localeCompare(b.name))
}

/** Two groups can cancel out, and are still open. */
export const isOpen = (friend: Friend): boolean => friend.groups.some((group) => group.amount !== 0n)

/** The groups that one payment in this currency settles. An archived group cannot be changed. */
export const openGroupsIn = (friend: Friend, currency: string): SharedGroup[] =>
  friend.groups.filter((group) => group.currency === currency && group.amount !== 0n && !group.isArchived)
