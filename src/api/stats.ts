import { supabase } from './supabase'

interface StatsRow {
  total: number
  count: number
  from: string | null
  to: string | null
  unit: 'day' | 'month'
  categories: { id: string; amount: number }[]
  members: { id: string; share: number; paid: number }[]
  periods: { start: string; amount: number }[]
  biggest: { id: string; description: string; amount: number; spent_on: string } | null
}

export type GroupStats = Awaited<ReturnType<typeof fetchGroupStats>>

/** What a group spent, added up by the server: payments between members do not count. */
export async function fetchGroupStats(groupId: string) {
  const { data, error } = await supabase.rpc('group_stats', { p_group_id: groupId })
  if (error) throw error
  const stats = data as unknown as StatsRow
  return {
    ...stats,
    total: BigInt(stats.total),
    categories: stats.categories.map((row) => ({ categoryId: row.id, amount: BigInt(row.amount) })),
    members: stats.members.map((row) => ({ memberId: row.id, share: BigInt(row.share), paid: BigInt(row.paid) })),
    /** Only the days or months with an expense. */
    periods: stats.periods.map((row) => ({ start: row.start, amount: BigInt(row.amount) })),
    biggest: stats.biggest && { ...stats.biggest, amount: BigInt(stats.biggest.amount) },
  }
}
