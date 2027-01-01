import type { ExpenseRecord, Transfer } from './balances'
import { toMoneyInput } from './money'

export interface ExportedExpense extends ExpenseRecord {
  description: string
  category: string
  spentOn: string
  amount: bigint
}

export interface ExportedPayment extends Transfer {
  settledOn: string
}

export interface GroupExport {
  currency: string
  /** Everyone who was ever in the group. */
  members: { id: string; name: string }[]
  expenses: ExportedExpense[]
  payments: ExportedPayment[]
}

/**
 * One line for each expense and payment, and a column for each person with what they paid minus
 * their share. So each column adds up to a balance, and the file reads like one from Splitwise,
 * which other apps can import.
 */
export function groupRows({ currency, members, expenses, payments }: GroupExport): string[][] {
  const nameOf = (id: string) => members.find((member) => member.id === id)?.name ?? ''
  const nets = (net: (id: string) => bigint) => members.map(({ id }) => signed(net(id)))
  const amountOf = (rows: ExpenseRecord['payers'], id: string) => rows.find((row) => row.memberId === id)?.amount ?? 0n

  const lines = [
    ...expenses.map((row) => ({
      date: row.spentOn,
      cells: [row.description, row.category, toMoneyInput(row.amount), currency, ...nets((id) => amountOf(row.payers, id) - amountOf(row.splits, id))],
    })),
    ...payments.map((row) => ({
      date: row.settledOn,
      cells: [
        `${nameOf(row.fromMemberId)} paid ${nameOf(row.toMemberId)}`, 'Payment', toMoneyInput(row.amount), currency,
        ...nets((id) => (id === row.fromMemberId ? row.amount : id === row.toMemberId ? -row.amount : 0n)),
      ],
    })),
  ].sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
  return [['Date', 'Description', 'Category', 'Cost', 'Currency', ...members.map((member) => member.name)], ...lines.map(({ date, cells }) => [date, ...cells])]
}

const signed = (amount: bigint) => (amount < 0n ? `-${toMoneyInput(-amount)}` : toMoneyInput(amount))
