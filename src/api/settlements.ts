import type { Transfer } from '@/domain/balances'
import type { Share } from '@/domain/money'
import type { Database } from './database.types'
import { PAGE_SIZE } from './expenses'
import { supabase } from './supabase'

export type SettlementMethod = Database['public']['Enums']['settlement_method']

export interface Settlement extends Transfer {
  id: string
  method: SettlementMethod
  settledOn: string
  note: string
}

/** Every member's balance. Above zero: the group owes them. Below zero: they owe the group. */
export async function fetchBalances(groupId: string): Promise<Share[]> {
  const { data, error } = await supabase.rpc('group_balances', { p_group_id: groupId })
  if (error) throw error
  return data.map((row) => ({ memberId: row.member_id, amount: BigInt(row.balance) }))
}

/** Who owes whom, without simplifying. */
export async function fetchDebts(groupId: string): Promise<Transfer[]> {
  const { data, error } = await supabase.rpc('group_debts', { p_group_id: groupId })
  if (error) throw error
  return data.map((row) => ({ fromMemberId: row.from_member_id, toMemberId: row.to_member_id, amount: BigInt(row.amount) }))
}

/** Marks where a page ended. */
export interface SettlementCursor {
  settledOn: string
  createdAt: string
}

/** The newest payments first. */
export async function fetchSettlementPage(groupId: string, after?: SettlementCursor): Promise<(Settlement & SettlementCursor)[]> {
  let query = supabase
    .from('settlements')
    .select('id, from_member_id, to_member_id, amount, method, settled_on, note, created_at')
    .eq('group_id', groupId)
    .order('settled_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE)
  if (after) {
    query = query.or(`settled_on.lt.${after.settledOn},and(settled_on.eq.${after.settledOn},created_at.lt."${after.createdAt}")`)
  }
  const { data, error } = await query
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    fromMemberId: row.from_member_id,
    toMemberId: row.to_member_id,
    amount: BigInt(row.amount),
    method: row.method,
    settledOn: row.settled_on,
    note: row.note,
    createdAt: row.created_at,
  }))
}

/** Every payment of a group, oldest first, for a file. */
export async function fetchAllSettlements(groupId: string): Promise<(Transfer & { settledOn: string })[]> {
  const rows = []
  // The API returns at most 1000 rows at a time.
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase
      .from('settlements')
      .select('from_member_id, to_member_id, amount, settled_on')
      .eq('group_id', groupId)
      .order('settled_on')
      .order('id')
      .range(start, start + 999)
    if (error) throw error
    rows.push(...data.map((row) => ({ fromMemberId: row.from_member_id, toMemberId: row.to_member_id, amount: BigInt(row.amount), settledOn: row.settled_on })))
    if (data.length < 1000) return rows
  }
}

/** The id comes from the caller, so sending the same payment again after a lost reply records it once. */
export async function recordSettlement(groupId: string, payment: Settlement): Promise<void> {
  const { error } = await supabase.rpc('record_settlement', {
    p_id: payment.id,
    p_group_id: groupId,
    p_from_member_id: payment.fromMemberId,
    p_to_member_id: payment.toMemberId,
    p_amount: Number(payment.amount),
    p_method: payment.method,
    p_settled_on: payment.settledOn,
    p_note: payment.note,
  })
  if (error) throw error
}

/** One payment to a friend that settles several groups: all of it is recorded, or nothing. */
export async function recordSettlements(payments: (Settlement & { groupId: string })[]): Promise<void> {
  const { error } = await supabase.rpc('record_settlements', {
    p_payments: payments.map((payment) => ({
      id: payment.id,
      group_id: payment.groupId,
      from_member_id: payment.fromMemberId,
      to_member_id: payment.toMemberId,
      amount: Number(payment.amount),
      method: payment.method,
      settled_on: payment.settledOn,
      note: payment.note,
    })),
  })
  if (error) throw error
}

/** The opposite of deleting. */
export async function restoreSettlement(id: string): Promise<void> {
  const { error } = await supabase.rpc('restore_settlement', { p_id: id })
  if (error) throw error
}

export async function deleteSettlement(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_settlement', { p_id: id })
  if (error) throw error
}
