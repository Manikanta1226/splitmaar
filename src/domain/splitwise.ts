import { parseCsv } from './csv'
import { isRealDate } from './dates'
import { guessCategory } from './guessCategory'
import { allocate, compareIds, MAX_AMOUNT, sum } from './money'

// Reads the CSV file that Splitwise exports for a group: a line for each expense, and a column
// for each person with what they paid minus what they owe. The payments are lines too.

export interface ImportedPart {
  /** The number of the person in "people". */
  person: number
  amount: bigint
}

export interface ImportedExpense {
  description: string
  date: string
  amount: bigint
  /** The icon name of a standard category, or undefined for "Other". */
  icon: string | undefined
  isEqual: boolean
  payers: ImportedPart[]
  splits: ImportedPart[]
}

export interface ImportedPayment {
  date: string
  from: number
  to: number
  amount: bigint
}

export interface ImportedCurrency {
  currency: string
  expenses: ImportedExpense[]
  payments: ImportedPayment[]
}

export interface SplitwiseFile {
  people: string[]
  /** The one with the most lines first. */
  currencies: ImportedCurrency[]
  /** Lines that could not be read, by their number in the file. */
  skipped: number[]
}

const ICONS: Record<string, string> = {
  'dining out': 'food', 'food and drink - other': 'food', liquor: 'food', groceries: 'cart',
  taxi: 'car', 'bus/train': 'car', car: 'car', 'gas/fuel': 'car', parking: 'car', bicycle: 'car', 'transportation - other': 'car', plane: 'airplane', hotel: 'airplane',
  rent: 'home', mortgage: 'home', maintenance: 'home', furniture: 'home', 'household supplies': 'home', cleaning: 'home', services: 'home', 'home - other': 'home', pets: 'home',
  electricity: 'flash', 'heat/gas': 'flash', water: 'flash', trash: 'flash', 'tv/phone/internet': 'flash', 'utilities - other': 'flash',
  clothing: 'shopping', electronics: 'shopping', movies: 'movie', music: 'movie', games: 'movie', sports: 'movie', 'entertainment - other': 'movie',
  'medical expenses': 'heart', insurance: 'heart', education: 'school', childcare: 'school', gifts: 'gift',
}

/** Null when this is not such a file. */
export function readSplitwise(text: string): SplitwiseFile | null {
  const rows = parseCsv(text)
  const headerIndex = rows.findIndex((row) => ['date', 'description', 'cost', 'currency'].every((name) => row.some((cell) => cell.trim().toLowerCase() === name)))
  const header = rows[headerIndex]?.map((cell) => cell.trim())
  if (!header) return null
  const column = (name: string) => header.findIndex((cell) => cell.toLowerCase() === name)
  const [date, description, category, cost, currency] = ['date', 'description', 'category', 'cost', 'currency'].map(column) as [number, number, number, number, number]
  const first = Math.max(date, description, category, cost, currency) + 1
  const people = header.slice(first).filter(Boolean)
  if (people.length === 0) return null

  const currencies = new Map<string, ImportedCurrency>()
  const skipped: number[] = []
  for (const [index, row] of rows.entries()) {
    const title = row[description]?.trim() ?? ''
    if (index <= headerIndex || row.every((cell) => cell.trim() === '') || /^total balance$/i.test(title)) continue
    const line = readLine(row[date] ?? '', row[cost] ?? '', people.map((_, person) => row[first + person] ?? ''))
    const code = row[currency]?.trim().toUpperCase() ?? ''
    if (!line || !/^[A-Z]{3}$/.test(code)) {
      skipped.push(index + 1)
      continue
    }
    const group = currencies.get(code) ?? { currency: code, expenses: [], payments: [] }
    currencies.set(code, group)

    const kind = category === -1 ? '' : (row[category] ?? '').trim().toLowerCase()
    const [payer, ...otherPayers] = line.nets.filter((net) => net.amount > 0n)
    const [debtor, ...otherDebtors] = line.nets.filter((net) => net.amount < 0n)
    if (kind === 'payment' && payer && debtor && otherPayers.length + otherDebtors.length === 0) {
      group.payments.push({ date: line.date, from: payer.person, to: debtor.person, amount: payer.amount })
      continue
    }
    const parts = toParts(line.cost, line.nets)
    if (!parts) {
      skipped.push(index + 1)
      continue
    }
    group.expenses.push({
      description: (title || 'Expense').slice(0, 200), date: line.date, amount: line.cost, icon: ICONS[kind] ?? guessCategory(title), ...parts,
    })
  }
  return {
    people,
    currencies: [...currencies.values()].filter((row) => row.expenses.length + row.payments.length > 0)
      .sort((a, b) => b.expenses.length + b.payments.length - (a.expenses.length + a.payments.length) || compareIds(a.currency, b.currency)),
    skipped,
  }
}

/** What each person gets back, or below zero owes, to compare with the numbers in Splitwise. */
export function importedBalances({ expenses, payments }: ImportedCurrency, people: number): bigint[] {
  const balances = Array.from({ length: people }, () => 0n)
  const add = (person: number, amount: bigint) => (balances[person] = balances[person]! + amount)
  for (const { payers, splits } of expenses) {
    for (const row of payers) add(row.person, row.amount)
    for (const row of splits) add(row.person, -row.amount)
  }
  for (const { from, to, amount } of payments) {
    add(from, amount)
    add(to, -amount)
  }
  return balances
}

/** Everyone who is on one of the records. */
export function peopleIn({ expenses, payments }: ImportedCurrency): Set<number> {
  return new Set([
    ...expenses.flatMap(({ payers, splits }) => [...payers, ...splits].map((row) => row.person)),
    ...payments.flatMap(({ from, to }) => [from, to]),
  ])
}

/** "goa-trip_2026-12-31_export.csv" was the group "Goa trip". */
export function groupNameOf(fileName: string): string {
  const name = fileName
    .replace(/\.[a-z]+$/i, '')
    .replace(/ \(\d+\)$/, '')
    .replace(/[_ -]*(\d{4}-\d\d-\d\d)?[_ -]*(export)?$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 50)
  return name && name[0]!.toUpperCase() + name.slice(1)
}

function readLine(date: string, cost: string, cells: string[]): { date: string; cost: bigint; nets: ImportedPart[] } | null {
  const day = date.trim().slice(0, 10)
  const amount = readNumber(cost)
  const nets = cells.map((cell, person) => ({ person, amount: cell.trim() === '' ? 0n : readNumber(cell) }))
  if (!isRealDate(day) || !amount || amount <= 0n || amount > MAX_AMOUNT) return null
  if (nets.some((net) => net.amount === null)) return null
  const known = nets as ImportedPart[]
  return sum(known.map((net) => net.amount)) === 0n ? { date: day, cost: amount, nets: known } : null
}

/**
 * The file has only what each person gets back or owes. Whoever owes has exactly that as their
 * share. What is left of the bill was the share of the people who paid.
 */
function toParts(cost: bigint, nets: ImportedPart[]): Pick<ImportedExpense, 'payers' | 'splits' | 'isEqual'> | null {
  const owing = nets.filter((net) => net.amount < 0n).map(({ person, amount }) => ({ person, amount: -amount }))
  const paying = nets.filter((net) => net.amount > 0n)
  const rest = cost - sum(owing.map((row) => row.amount))
  if (paying.length === 0 || rest < 0n) return null
  const own = allocate(rest, paying.map(({ person }) => ({ memberId: String(person).padStart(3, '0'), weight: 1n })))
  const payers = paying.map(({ person, amount }, index) => ({ person, amount: amount + own[index]!.amount }))
  const splits = [...paying.map(({ person }, index) => ({ person, amount: own[index]!.amount })), ...owing].filter((row) => row.amount > 0n)
  const amounts = splits.map((row) => row.amount)
  const smallest = amounts.reduce((least, amount) => (amount < least ? amount : least))
  return { payers, splits, isEqual: amounts.every((amount) => amount - smallest <= 1n) }
}

/** "-1,234.5" as paise. */
function readNumber(text: string): bigint | null {
  const match = /^(-)?(\d+)(?:\.(\d{1,2})0*)?$/.exec(text.trim().replaceAll(',', ''))
  if (!match) return null
  const amount = BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'))
  return match[1] ? -amount : amount
}
