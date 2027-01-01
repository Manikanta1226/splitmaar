import type { DaySpending } from '@/domain/outlook'
import type { SpendingRow } from '@/domain/spending'
import { supabase } from './supabase'

/** The user's own spending per month, currency and category: personal expenses and their share of group expenses. */
export async function fetchSpending(from: string, to: string): Promise<SpendingRow[]> {
  const { data, error } = await supabase.rpc('monthly_spending', { p_from: from, p_to: to })
  if (error) throw error
  return data.map((row) => ({ month: row.month, currency: row.currency, categoryId: row.category_id, amount: BigInt(row.amount) }))
}

/** The same per day. */
export async function fetchDailySpending(from: string, to: string): Promise<DaySpending[]> {
  const rows: DaySpending[] = []
  // The API returns at most 1000 rows at a time.
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.rpc('daily_spending', { p_from: from, p_to: to }).range(start, start + 999)
    if (error) throw error
    rows.push(...data.map((row) => ({ date: row.spent_on, currency: row.currency, categoryId: row.category_id, amount: BigInt(row.amount) })))
    if (data.length < 1000) return rows
  }
}

export type ExportRow = Awaited<ReturnType<typeof fetchExport>>[number]

/** The same expenses one by one, oldest first. */
export async function fetchExport(from: string, to: string) {
  const rows = []
  // The API returns at most 1000 rows at a time.
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.rpc('export_spending', { p_from: from, p_to: to }).range(start, start + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}
