import type { UsualSplit } from '@/domain/expenseDraft'
import { siteUrl } from '@/platform/native'
import type { Database } from './database.types'
import type { CurrencyCode } from './profile'
import { supabase } from './supabase'

export type GroupType = Database['public']['Enums']['group_type']
export type Group = NonNullable<Awaited<ReturnType<typeof fetchGroup>>>
export type Member = Group['group_members'][number]

/** The one that was used last first, each with the user's own balance: below zero, they owe the group. */
export async function fetchGroups() {
  const { data, error } = await supabase.rpc('my_groups')
  if (error) throw error
  return data.map(({ member_count, balance, ...group }) => ({
    ...group,
    // The generated type does not know that this one can be empty.
    archived_at: group.archived_at as string | null,
    memberCount: member_count,
    balance: BigInt(balance),
  }))
}

/** Null when the group does not exist or the user is not in it. Includes members who left, for old expenses. */
export async function fetchGroup(groupId: string) {
  const { data, error } = await supabase
    .from('groups')
    .select('id, name, type, currency, simplify_debts, archived_at, budget, budget_until, usual_split, group_members(id, user_id, display_name, role, left_at, profiles(avatar, upi_id))')
    .eq('id', groupId)
    .order('created_at', { referencedTable: 'group_members' })
    .maybeSingle()
  if (error) throw error
  return data && { ...data, budget: data.budget === null ? null : BigInt(data.budget), usual_split: data.usual_split as UsualSplit | null }
}

export interface GroupDetails {
  name: string
  type: GroupType
  currency: CurrencyCode
}

/** The id comes from the caller, so trying again never creates a second group. */
export async function createGroup(id: string, details: GroupDetails): Promise<void> {
  const { error } = await supabase.rpc('create_group', {
    p_id: id, p_name: details.name, p_type: details.type, p_currency: details.currency,
  })
  if (error) throw error
}

export async function updateGroup(groupId: string, changes: Partial<GroupDetails> & { simplifyDebts?: boolean; archived?: boolean }): Promise<void> {
  const { error } = await supabase.rpc('update_group', {
    p_group_id: groupId, p_name: changes.name, p_type: changes.type, p_currency: changes.currency,
    p_simplify_debts: changes.simplifyDebts, p_archived: changes.archived,
  })
  if (error) throw error
}

/** No amount removes the budget. "until" is the last day of a trip. */
export async function setGroupBudget(groupId: string, amount: bigint | null, until: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_group_budget', {
    p_group_id: groupId, p_amount: amount === null ? undefined : Number(amount), p_until: until ?? undefined,
  })
  if (error) throw error
}

/** How new expenses are divided at first. Null means equally. */
export async function setUsualSplit(groupId: string, split: UsualSplit | null): Promise<void> {
  const { error } = await supabase.rpc('set_usual_split', { p_group_id: groupId, p_split: split && { method: split.method, values: split.values } })
  if (error) throw error
}

export async function addGuest(id: string, groupId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc('add_guest', { p_id: id, p_group_id: groupId, p_name: name })
  if (error) throw error
}

/** Leaves the group when it is the user's own member id. */
export async function removeMember(memberId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_member', { p_member_id: memberId })
  if (error) throw error
}

// Invites --------------------------------------------------------------------

export interface Invite {
  code: string
  link: string
  expiresAt: string
}

/** With a guest's member id, whoever uses the invite takes over that guest. */
export async function createInvite(groupId: string, guestId?: string): Promise<Invite> {
  const { data, error } = await supabase.rpc('create_invite', { p_group_id: groupId, p_claim_member_id: guestId }).single()
  if (error) throw error
  return { code: data.code, link: `${siteUrl}/join/${data.code}`, expiresAt: data.expires_at }
}

export async function revokeInvites(groupId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_invites', { p_group_id: groupId })
  if (error) throw error
}

export async function previewInvite(code: string) {
  const { data, error } = await supabase.rpc('preview_invite', { p_code: code }).single()
  if (error) throw error
  // The generated type does not know that this one can be empty.
  return { ...data, guest_name: data.guest_name as string | null }
}

/** Returns the id of the group. */
export async function joinGroup(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_group', { p_code: code })
  if (error) throw error
  return data
}
