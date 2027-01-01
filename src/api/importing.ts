import type { ImportedCurrency, ImportedPart } from '@/domain/splitwise'
import type { Json } from './database.types'
import { supabase } from './supabase'

/** As much as the database takes at once. */
const BATCH = 500

export interface ImportBatch {
  expenses: Json[]
  payments: Json[]
}

/**
 * Gives every record its id, so that a batch can be sent again after a lost reply.
 * The people of the file are numbers, and memberIds has the member for each.
 */
export function toBatches(records: ImportedCurrency, memberIds: readonly string[], categoryOf: (icon: string | undefined) => string): ImportBatch[] {
  const parts = (rows: ImportedPart[]) => rows.map(({ person, amount }) => ({ member_id: memberIds[person]!, amount: Number(amount) }))
  const expenses = records.expenses.map((row) => ({
    id: crypto.randomUUID(), description: row.description, amount: Number(row.amount), spent_on: row.date, category_id: categoryOf(row.icon),
    split_method: row.isEqual ? 'equal' : 'exact', payers: parts(row.payers), splits: parts(row.splits),
  }))
  const payments = records.payments.map((row) => ({
    id: crypto.randomUUID(), from_member_id: memberIds[row.from]!, to_member_id: memberIds[row.to]!, amount: Number(row.amount), settled_on: row.date,
  }))
  const batches: ImportBatch[] = []
  for (let start = 0; start < expenses.length; start += BATCH) batches.push({ expenses: expenses.slice(start, start + BATCH), payments: [] })
  for (let start = 0; start < payments.length; start += BATCH) batches.push({ expenses: [], payments: payments.slice(start, start + BATCH) })
  return batches
}

/** All records of a batch are added, or none. */
export async function sendBatch(groupId: string, { expenses, payments }: ImportBatch): Promise<void> {
  const { error } = await supabase.rpc('import_records', { p_group_id: groupId, p_expenses: expenses, p_payments: payments })
  if (error) throw error
}
