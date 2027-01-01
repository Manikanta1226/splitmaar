import { localDate } from '@/domain/dates'
import type { Database } from './database.types'
import { PAGE_SIZE, plainPattern, type ExpenseCursor } from './expenses'
import type { CurrencyCode } from './profile'
import { supabase } from './supabase'

// Everything here belongs to one user, and nobody else can read it.

type Enums = Database['public']['Enums']
export type PaymentMethod = Enums['payment_method']
export type Frequency = Enums['recurrence']

// Categories -----------------------------------------------------------------

export type Category = Awaited<ReturnType<typeof fetchCategories>>[number]

/** The standard ones first, then the user's own. Removed ones are included, because older expenses still use them. */
export async function fetchCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, icon, owner_id, archived_at')
    .order('position')
    .order('name')
  if (error) throw error
  return data
}

export async function addCategory(id: string, userId: string, details: { name: string; icon: string }): Promise<void> {
  // Sending the same category again after a lost reply changes nothing.
  const { error } = await supabase
    .from('categories')
    .upsert({ id, owner_id: userId, ...details }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw error
}

export async function updateCategory(id: string, changes: { name?: string; icon?: string; archived_at?: string }): Promise<void> {
  const { error } = await supabase.from('categories').update(changes).eq('id', id)
  if (error) throw error
}

// Personal expenses ----------------------------------------------------------

export interface PersonalDetails {
  amount: bigint
  currency: CurrencyCode
  description: string
  categoryId: string
  paymentMethod: PaymentMethod | null
}

export interface PersonalExpense extends PersonalDetails {
  id: string
  version: number
  spentOn: string
}

export interface PersonalFilters {
  text?: string
  categoryId?: string
  from?: string
  to?: string
  min?: bigint
  max?: bigint
}

/** The user's own expenses, newest first. Group expenses are on the screen of their group. */
export async function fetchPersonalPage(userId: string, filters: PersonalFilters, after?: ExpenseCursor) {
  let query = supabase
    .from('expenses')
    .select('id, description, amount, currency, spent_on, created_at, category_id, payment_method, recurring_on')
    .eq('owner_id', userId)
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE)
  if (filters.text) query = query.filter('description', 'imatch', plainPattern(filters.text))
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
  if (filters.from) query = query.gte('spent_on', filters.from)
  if (filters.to) query = query.lte('spent_on', filters.to)
  if (filters.min !== undefined) query = query.gte('amount', Number(filters.min))
  if (filters.max !== undefined) query = query.lte('amount', Number(filters.max))
  if (after) {
    query = query.or(`spent_on.lt.${after.spentOn},and(spent_on.eq.${after.spentOn},created_at.lt."${after.createdAt}")`)
  }
  const { data, error } = await query
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    description: row.description,
    amount: BigInt(row.amount),
    currency: row.currency,
    spentOn: row.spent_on,
    createdAt: row.created_at,
    categoryId: row.category_id,
    paymentMethod: row.payment_method,
    isRecurring: row.recurring_on !== null,
  }))
}

/** Null when it was deleted, or belongs to someone else. */
export async function fetchPersonalExpense(userId: string, id: string): Promise<PersonalExpense | null> {
  const { data, error } = await supabase
    .from('expenses')
    .select('id, version, description, amount, currency, spent_on, category_id, payment_method')
    .eq('id', id)
    .eq('owner_id', userId)
    .maybeSingle()
  if (error) throw error
  return (
    data && {
      id: data.id,
      version: data.version,
      description: data.description,
      amount: BigInt(data.amount),
      currency: data.currency,
      spentOn: data.spent_on,
      categoryId: data.category_id,
      paymentMethod: data.payment_method,
    }
  )
}

/** Adds the expense, or changes it when version is given. Safe to send again after a lost reply. */
export async function savePersonalExpense(id: string, version: number | undefined, details: PersonalDetails & { spentOn: string }): Promise<void> {
  const { error } = await supabase.rpc('save_personal_expense', {
    p_id: id,
    p_version: version,
    p_description: details.description,
    p_amount: Number(details.amount),
    p_currency: details.currency,
    p_spent_on: details.spentOn,
    p_category_id: details.categoryId,
    p_payment_method: details.paymentMethod ?? undefined,
  })
  if (error) throw error
}

// Recurring expenses ---------------------------------------------------------

export interface RecurringExpense extends PersonalDetails {
  id: string
  frequency: Frequency
  startOn: string
  nextOn: string
  endOn: string | null
}

export async function fetchRecurring(): Promise<RecurringExpense[]> {
  const { data, error } = await supabase
    .from('recurring_expenses')
    .select('id, description, amount, currency, category_id, payment_method, frequency, start_on, next_on, end_on')
    .order('next_on')
    .order('id')
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    description: row.description,
    amount: BigInt(row.amount),
    currency: row.currency,
    categoryId: row.category_id,
    paymentMethod: row.payment_method,
    frequency: row.frequency,
    startOn: row.start_on,
    nextOn: row.next_on,
    endOn: row.end_on,
  }))
}

const toColumns = (details: PersonalDetails) => ({
  description: details.description,
  amount: Number(details.amount),
  currency: details.currency,
  category_id: details.categoryId,
  payment_method: details.paymentMethod,
})

/** Also creates the expenses that are due by today. */
export async function addRecurring(
  id: string, userId: string, details: PersonalDetails & { frequency: Frequency; startOn: string; endOn: string | null },
): Promise<void> {
  const { frequency, startOn, endOn } = details
  const { error } = await supabase
    .from('recurring_expenses')
    .upsert({ id, user_id: userId, ...toColumns(details), frequency, start_on: startOn, next_on: startOn, end_on: endOn })
  if (error) throw error
  await createDueExpenses()
}

/** Changes what is created from now on. Expenses that already exist stay as they are. */
export async function updateRecurring(id: string, details: PersonalDetails & { endOn: string | null }): Promise<void> {
  const { error } = await supabase
    .from('recurring_expenses')
    .update({ ...toColumns(details), end_on: details.endOn })
    .eq('id', id)
  if (error) throw error
}

export async function deleteRecurring(id: string): Promise<void> {
  const { error } = await supabase.from('recurring_expenses').delete().eq('id', id)
  if (error) throw error
}

/** Creates the recurring expenses that are due by today and returns how many. Never creates one twice. */
export async function createDueExpenses(): Promise<number> {
  const { data, error } = await supabase.rpc('generate_recurring', { p_today: localDate() })
  if (error) throw error
  return data
}

// Budgets --------------------------------------------------------------------

export interface Budget {
  id: string
  /** Null is the overall budget. */
  categoryId: string | null
  amount: bigint
  currency: CurrencyCode
}

export async function fetchBudgets(): Promise<Budget[]> {
  const { data, error } = await supabase.from('budgets').select('id, category_id, amount, currency')
  if (error) throw error
  return data.map((row) => ({ id: row.id, categoryId: row.category_id, amount: BigInt(row.amount), currency: row.currency }))
}

/** There is one budget for each category, so this replaces an older one. */
export async function saveBudget(userId: string, budget: Omit<Budget, 'id'>): Promise<void> {
  const { error } = await supabase
    .from('budgets')
    .upsert(
      { user_id: userId, category_id: budget.categoryId, amount: Number(budget.amount), currency: budget.currency },
      { onConflict: 'user_id,category_id' },
    )
  if (error) throw error
}

export async function deleteBudget(id: string): Promise<void> {
  const { error } = await supabase.from('budgets').delete().eq('id', id)
  if (error) throw error
}
