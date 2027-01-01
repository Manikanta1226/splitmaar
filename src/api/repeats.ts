import { localDate } from '@/domain/dates'
import type { Frequency } from './personal'
import { supabase } from './supabase'

// Bills of a group that come back every week or month. Each new one is a copy of the last.

export type Repeat = Awaited<ReturnType<typeof fetchRepeats>>[number]

/** The next one first. Without a group: those of all open groups. */
export async function fetchRepeats(groupId?: string) {
  const { data, error } = await supabase.rpc('group_repeats', { p_group_id: groupId })
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    currency: row.currency,
    frequency: row.frequency,
    nextOn: row.next_on,
    /** The expense that the next one is a copy of. */
    expenseId: row.expense_id,
    isDeleted: row.is_deleted,
    description: row.description,
    categoryId: row.category_id,
    amount: BigInt(row.amount),
    myShare: BigInt(row.my_share),
    /** Someone on it has left the group, so nothing is added until it is set up again. */
    isPaused: row.is_paused,
  }))
}

/** The id comes from the caller, so trying again never starts it twice. Replaces an older rhythm. */
export async function repeatExpense(id: string, expenseId: string, frequency: Frequency): Promise<void> {
  const { error } = await supabase.rpc('repeat_expense', { p_id: id, p_expense_id: expenseId, p_frequency: frequency, p_today: localDate() })
  if (error) throw error
}

/** Any expense of the series will do. What was added so far stays. */
export async function stopRepeating(expenseId: string): Promise<void> {
  const { error } = await supabase.rpc('stop_repeating', { p_expense_id: expenseId })
  if (error) throw error
}
