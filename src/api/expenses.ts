import { parseRate, rateText, type OriginalAmount } from '@/domain/exchange'
import type { ExpenseSplit } from '@/domain/expenseDraft'
import type { Share } from '@/domain/money'
import { removeFiles } from './files'
import { compressImage } from './image'
import type { Frequency } from './personal'
import { supabase } from './supabase'

export const PAGE_SIZE = 30

// The API sends amounts as JSON numbers. The largest allowed amount, 100 crore rupees
// in paise, is far below the point where those stop being exact.
const toShares = (rows: { member_id: string; amount: number }[]): Share[] =>
  rows.map((row) => ({ memberId: row.member_id, amount: BigInt(row.amount) }))

/** "2.75260000" as millionths. */
const readRate = (text: string): bigint => parseRate(text.replace(/0+$/, ''))!

/** Marks where a page ended. */
export interface ExpenseCursor {
  spentOn: string
  createdAt: string
}

export type ExpenseListItem = Awaited<ReturnType<typeof fetchExpensePage>>[number]

/** Finds a piece of text. "imatch" reads a pattern, so every special character is made to stand for itself. With "like", the API gives * a meaning that cannot be turned off. */
export const plainPattern = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

export interface ExpenseFilters {
  text?: string
  categoryId?: string
}

/** The newest expenses first, with only the user's own share. */
export async function fetchExpensePage(groupId: string, myMemberId: string, filters: ExpenseFilters, after?: ExpenseCursor) {
  let query = supabase
    .from('expenses')
    .select('id, description, amount, spent_on, created_at, category_id, group_recurring_id, expense_payers(member_id, amount), expense_splits(member_id, amount)')
    .eq('group_id', groupId)
    .eq('expense_splits.member_id', myMemberId)
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE)
  if (filters.text) query = query.filter('description', 'imatch', plainPattern(filters.text))
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
  if (after) {
    query = query.or(`spent_on.lt.${after.spentOn},and(spent_on.eq.${after.spentOn},created_at.lt."${after.createdAt}")`)
  }
  const { data, error } = await query
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    description: row.description,
    amount: BigInt(row.amount),
    spentOn: row.spent_on,
    createdAt: row.created_at,
    categoryId: row.category_id,
    payers: toShares(row.expense_payers),
    myShare: toShares(row.expense_splits)[0]?.amount ?? null,
    isRepeating: row.group_recurring_id !== null,
  }))
}

export interface ExpenseDetails {
  description: string
  spentOn: string
  categoryId: string
  receiptPath: string | null
  split: ExpenseSplit
  /** What was paid in another currency, or null. */
  original: OriginalAmount | null
}

export interface Expense extends ExpenseDetails {
  id: string
  version: number
  createdBy: string
  repeat: { frequency: Frequency; nextOn: string } | null
}

/** Null when it was deleted, or the user cannot see it. */
export async function fetchExpense(groupId: string, expenseId: string): Promise<Expense | null> {
  const { data, error } = await supabase
    .from('expenses')
    .select(
      `id, description, amount, spent_on, category_id, split_method, receipt_path, version, created_by_member_id,
      original_currency, original_amount, exchange_rate::text, group_recurring(frequency, next_on),
      expense_payers(member_id, amount), expense_splits(member_id, amount, input_value), expense_items(name, amount, member_ids)`,
    )
    .eq('id', expenseId)
    .eq('group_id', groupId)
    .order('member_id', { referencedTable: 'expense_payers' })
    .order('member_id', { referencedTable: 'expense_splits' })
    .order('position', { referencedTable: 'expense_items' })
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id,
    version: data.version,
    description: data.description,
    spentOn: data.spent_on,
    categoryId: data.category_id,
    receiptPath: data.receipt_path,
    // The database requires these two for every group expense.
    createdBy: data.created_by_member_id!,
    // The three are always there together.
    original: data.original_currency === null
      ? null
      : { currency: data.original_currency, amount: BigInt(data.original_amount!), rate: readRate(data.exchange_rate) },
    repeat: data.group_recurring && { frequency: data.group_recurring.frequency, nextOn: data.group_recurring.next_on },
    split: {
      total: BigInt(data.amount),
      method: data.split_method!,
      payers: toShares(data.expense_payers),
      splits: data.expense_splits.map((row) => ({
        memberId: row.member_id,
        amount: BigInt(row.amount),
        inputValue: row.input_value === null ? null : BigInt(row.input_value),
      })),
      items: data.expense_items.map((row) => ({ name: row.name, amount: BigInt(row.amount), memberIds: row.member_ids })),
    },
  }
}

/**
 * Adds the expense, or changes it when version is given. The id comes from the caller,
 * so the same save can be sent again after a lost reply without adding a second expense.
 */
export async function saveExpense(groupId: string, id: string, version: number | undefined, details: ExpenseDetails): Promise<void> {
  const { split, original } = details
  const { error } = await supabase.rpc('save_group_expense', {
    p_id: id,
    p_group_id: groupId,
    p_version: version,
    p_description: details.description,
    p_amount: Number(split.total),
    p_spent_on: details.spentOn,
    p_category_id: details.categoryId,
    p_split_method: split.method,
    p_payers: split.payers.map((row) => ({ member_id: row.memberId, amount: Number(row.amount) })),
    p_splits: split.splits.map((row) => ({
      member_id: row.memberId,
      amount: Number(row.amount),
      input_value: row.inputValue === null ? null : Number(row.inputValue),
    })),
    p_items: split.items.map((item) => ({ name: item.name, amount: Number(item.amount), member_ids: item.memberIds })),
    p_receipt_path: details.receiptPath ?? undefined,
    p_original_currency: original?.currency,
    p_original_amount: original ? Number(original.amount) : undefined,
    // At most 12 digits, which is far from where a JSON number stops being exact.
    p_exchange_rate: original ? Number(rateText(original.rate)) : undefined,
  })
  if (error) throw error
}

export async function deleteExpense(id: string, version: number): Promise<void> {
  const { error } = await supabase.rpc('delete_expense', { p_id: id, p_version: version })
  if (error) throw error
}

/** The rates that this group used before, the latest of each currency. */
export async function fetchRates(groupId: string): Promise<Map<string, bigint>> {
  const { data, error } = await supabase
    .from('expenses')
    .select('original_currency, exchange_rate::text')
    .eq('group_id', groupId)
    .not('original_currency', 'is', null)
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE)
  if (error) throw error
  const rates = new Map<string, bigint>()
  for (const row of data) if (!rates.has(row.original_currency!)) rates.set(row.original_currency!, readRate(row.exchange_rate))
  return rates
}

/** The opposite of deleting. */
export async function restoreExpense(id: string): Promise<void> {
  const { error } = await supabase.rpc('restore_expense', { p_id: id })
  if (error) throw error
}

export async function fetchDefaultCategories() {
  const { data, error } = await supabase.from('categories').select('id, name, icon').is('owner_id', null).order('position')
  if (error) throw error
  return data
}

/** Every expense of a group with who paid and who owes, oldest first, for a file. */
export async function fetchGroupExport(groupId: string) {
  const rows = []
  // The API returns at most 1000 rows at a time.
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase
      .from('expenses')
      .select('id, description, amount, spent_on, category_id, expense_payers(member_id, amount), expense_splits(member_id, amount)')
      .eq('group_id', groupId)
      .order('spent_on')
      .order('created_at')
      .order('id')
      .range(start, start + 999)
    if (error) throw error
    rows.push(...data.map((row) => ({
      description: row.description,
      amount: BigInt(row.amount),
      spentOn: row.spent_on,
      categoryId: row.category_id,
      payers: toShares(row.expense_payers),
      splits: toShares(row.expense_splits),
    })))
    if (data.length < 1000) return rows
  }
}

// Receipts -------------------------------------------------------------------

/** Shrinks the photo on the device and uploads it. Returns its path, which is saved with the expense. */
export async function uploadReceipt(groupId: string, expenseId: string, file: Blob): Promise<string> {
  const image = await compressImage(file, { maxSide: 1600, maxBytes: 300_000 })
  const path = `${groupId}/${expenseId}/${crypto.randomUUID()}.${image.type === 'image/webp' ? 'webp' : 'jpg'}`
  const { error } = await supabase.storage.from('receipts').upload(path, image, { contentType: image.type, cacheControl: '31536000' })
  if (error) throw error
  return path
}

/** Removes photos that the saved expense no longer uses. */
export const removeOldReceipts = (groupId: string, expenseId: string, keepPath: string | null) =>
  removeFiles('receipts', `${groupId}/${expenseId}`, keepPath)

/** A private link that works for ten minutes. */
export async function receiptUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}

// Comments -------------------------------------------------------------------

/** The latest 100, oldest first. */
export async function fetchComments(expenseId: string) {
  const { data, error } = await supabase
    .from('comments')
    .select('id, member_id, body, created_at')
    .eq('expense_id', expenseId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return data.reverse()
}

export async function addComment(id: string, expenseId: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('add_comment', { p_id: id, p_expense_id: expenseId, p_body: body })
  if (error) throw error
}

export async function deleteComment(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_comment', { p_id: id })
  if (error) throw error
}
