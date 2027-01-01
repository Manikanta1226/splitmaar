import type { Circle } from '@/domain/friends'
import { supabase } from './supabase'

interface MemberRow { id: string; user_id: string | null; name: string; has_left: boolean; balance: number; avatar: string | null; upi_id: string | null }
interface DebtRow { from: string; to: string; amount: number }

/** All groups of the user with everyone's balance, in one request. */
export async function fetchCircles(): Promise<Circle[]> {
  const { data, error } = await supabase.rpc('my_circle')
  if (error) throw error
  return data.map((row) => ({
    groupId: row.group_id,
    groupName: row.name,
    type: row.type,
    currency: row.currency,
    simplifyDebts: row.simplify_debts,
    isArchived: row.is_archived,
    myId: row.my_member_id,
    members: (row.members as unknown as MemberRow[]).map((member) => ({
      id: member.id, userId: member.user_id, name: member.name, avatar: member.avatar, upiId: member.upi_id, hasLeft: member.has_left,
      balance: BigInt(member.balance),
    })),
    debts: (row.debts as unknown as DebtRow[]).map((debt) => ({ fromMemberId: debt.from, toMemberId: debt.to, amount: BigInt(debt.amount) })),
  }))
}

/** Asks someone in the app to settle up. Only the two of them see it. */
export async function remind(memberId: string): Promise<void> {
  const { error } = await supabase.rpc('remind', { p_member_id: memberId })
  if (error) throw error
}
