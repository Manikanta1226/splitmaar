import { formatMoney, parseMoney, toMoneyInput, type Share } from './money'
import { splitExpense, type SplitInput, type SplitProblem, type SplitResult } from './split'

export type SplitMethod = SplitInput['method']

export interface SplitRow extends Share {
  /** What was typed, for editing later: basis points, or a number of shares. */
  inputValue: bigint | null
}

export interface BillItem {
  name: string
  amount: bigint
  memberIds: string[]
}

/** Who paid and who owes. Payments and shares both add up to the total exactly. */
export interface ExpenseSplit {
  total: bigint
  method: SplitMethod
  payers: Share[]
  splits: SplitRow[]
  items: BillItem[]
}

/** The form exactly as typed. A member with an empty field takes no part. */
export interface SplitDraft {
  severalPayers: boolean
  payerId: string
  paid: Record<string, string>
  method: SplitMethod
  included: string[]
  exact: Record<string, string>
  percentages: Record<string, string>
  shares: Record<string, string>
  items: ItemDraft[]
}

export interface ItemDraft {
  id: string
  name: string
  amount: string
  memberIds: string[]
}

export interface DraftResult {
  /** Ready to save, or null while something is missing. */
  split: ExpenseSplit | null
  /** Each person's share so far. */
  preview: Map<string, bigint>
  payerProblem: string | null
  splitProblem: string | null
}

/** Everyone shares equally and one person paid, so most expenses need no further input. */
export function newDraft(payerId: string, memberIds: string[]): SplitDraft {
  return {
    severalPayers: false, payerId, paid: {},
    method: 'equal', included: [...memberIds], exact: {}, percentages: {}, shares: {}, items: [],
  }
}

export function draftFromSplit(split: ExpenseSplit, newId: () => string): SplitDraft {
  const draft = newDraft(split.payers[0]?.memberId ?? '', split.splits.map((row) => row.memberId))
  draft.method = split.method
  draft.severalPayers = split.payers.length > 1
  draft.paid = Object.fromEntries(split.payers.map((row) => [row.memberId, toMoneyInput(row.amount)]))
  const typed = (text: (row: SplitRow) => string) => Object.fromEntries(split.splits.map((row) => [row.memberId, text(row)]))
  if (split.method === 'exact') draft.exact = typed((row) => toMoneyInput(row.amount))
  if (split.method === 'percentage') draft.percentages = typed((row) => toMoneyInput(row.inputValue ?? 0n))
  if (split.method === 'shares') draft.shares = typed((row) => String(row.inputValue ?? 0n))
  draft.items = split.items.map((item) => ({ id: newId(), name: item.name, amount: toMoneyInput(item.amount), memberIds: [...item.memberIds] }))
  return draft
}

/** How a group divides most of its bills, when that is not equally. */
export interface UsualSplit {
  method: 'shares' | 'percentage'
  /** For each member a number of shares, or hundredths of a percent. */
  values: Record<string, number>
}

/**
 * Starts with the usual split of the group. When someone joined or left since, it no longer
 * fits: the draft stays as it is, instead of quietly leaving a person out.
 */
export function withUsualSplit(draft: SplitDraft, usual: UsualSplit | null, memberIds: readonly string[]): SplitDraft {
  if (!usual || memberIds.length !== Object.keys(usual.values).length || memberIds.some((id) => !(id in usual.values))) return draft
  const typed = Object.fromEntries(
    Object.entries(usual.values)
      .filter(([, value]) => value > 0)
      .map(([id, value]) => [id, usual.method === 'shares' ? String(value) : toMoneyInput(BigInt(value))]),
  )
  return { ...draft, method: usual.method, [usual.method === 'shares' ? 'shares' : 'percentages']: typed }
}

/** The same split as the usual one of the group. Null means equally, and undefined that it cannot be one: only everyone, by shares or percent, is a rule for later. */
export function toUsualSplit(split: ExpenseSplit, memberIds: readonly string[]): UsualSplit | null | undefined {
  const isEveryoneIn = memberIds.every((id) => split.splits.some((row) => row.memberId === id))
  if (split.method === 'equal') return isEveryoneIn ? null : undefined
  if (split.method !== 'shares' && split.method !== 'percentage') return undefined
  if (split.splits.some((row) => !memberIds.includes(row.memberId))) return undefined
  const valueOf = (id: string) => Number(split.splits.find((row) => row.memberId === id)?.inputValue ?? 0n)
  return { method: split.method, values: Object.fromEntries(memberIds.map((id) => [id, valueOf(id)])) }
}

/** Changes the method and fills in a sensible start, so the new fields are not all empty. */
export function withMethod(draft: SplitDraft, method: SplitMethod, newId: () => string): SplitDraft {
  const next = { ...draft, method }
  if (method === 'shares' && Object.values(draft.shares).every((text) => text.trim() === '')) {
    next.shares = Object.fromEntries(draft.included.map((id) => [id, '1']))
  }
  if (method === 'itemised' && draft.items.length === 0) next.items = [{ id: newId(), name: '', amount: '', memberIds: [] }]
  return next
}

/** Turns the form into an exact split, and says what is still missing. */
export function readDraft(total: bigint | null, draft: SplitDraft, currency: string): DraftResult {
  if (total === null || total <= 0n) return { split: null, preview: new Map(), payerProblem: null, splitProblem: null }

  const payers = readPayers(total, draft, currency)
  const splits = readSplits(total, draft, currency)
  return {
    split:
      payers.problem === null && splits.problem === null
        ? { total, method: draft.method, payers: payers.rows, splits: splits.rows, items: splits.items }
        : null,
    preview: new Map(splits.rows.map((row) => [row.memberId, row.amount])),
    payerProblem: payers.problem,
    splitProblem: splits.problem,
  }
}

function readPayers(total: bigint, draft: SplitDraft, currency: string): { rows: Share[]; problem: string | null } {
  if (!draft.severalPayers) return { rows: [{ memberId: draft.payerId, amount: total }], problem: null }
  const typed = readFields(draft.paid, parseMoney)
  if (typed.wrong !== null) return { rows: [], problem: notANumber(typed.wrong) }
  // A payment of zero is no payment.
  const amounts = typed.rows.flatMap(({ memberId, value }) => (value > 0n ? [{ memberId, amount: value }] : []))
  const { shares, problem } = splitExpense(total, { method: 'exact', amounts })
  if (problem?.code === 'no_members') return { rows: [], problem: 'Enter who paid what' }
  return { rows: shares, problem: problem && problemText(problem, currency) }
}

function readSplits(total: bigint, draft: SplitDraft, currency: string): { rows: SplitRow[]; items: BillItem[]; problem: string | null } {
  const finish = ({ shares, problem }: SplitResult, inputs = new Map<string, bigint>(), items: BillItem[] = []) => ({
    rows: shares.map((row) => ({ ...row, inputValue: inputs.get(row.memberId) ?? null })),
    items,
    problem: problem && problemText(problem, currency, draft.method),
  })
  const wrong = (text: string) => ({ rows: [], items: [], problem: notANumber(text) })

  switch (draft.method) {
    case 'equal':
      return finish(splitExpense(total, { method: 'equal', memberIds: draft.included }))

    case 'exact': {
      const typed = readFields(draft.exact, parseMoney)
      if (typed.wrong !== null) return wrong(typed.wrong)
      return finish(splitExpense(total, { method: 'exact', amounts: typed.rows.map(({ memberId, value }) => ({ memberId, amount: value })) }))
    }

    case 'percentage': {
      // Two decimals, the same as money: 33.33% is 3333 basis points.
      const typed = readFields(draft.percentages, parseMoney)
      if (typed.wrong !== null) return wrong(typed.wrong)
      const percentages = typed.rows.map(({ memberId, value }) => ({ memberId, basisPoints: value }))
      return finish(splitExpense(total, { method: 'percentage', percentages }), inputsOf(typed.rows))
    }

    case 'shares': {
      const typed = readFields(draft.shares, (text) => (/^\d{1,4}$/.test(text.trim()) ? BigInt(text.trim()) : null))
      if (typed.wrong !== null) return { rows: [], items: [], problem: `Shares must be whole numbers, not “${typed.wrong}”` }
      const shares = typed.rows.map(({ memberId, value }) => ({ memberId, count: value }))
      return finish(splitExpense(total, { method: 'shares', shares }), inputsOf(typed.rows))
    }

    case 'itemised': {
      const items: BillItem[] = []
      const used = draft.items.filter((item) => item.name.trim() !== '' || item.amount.trim() !== '' || item.memberIds.length > 0)
      for (const [index, item] of used.entries()) {
        const name = item.name.trim() || `Item ${index + 1}`
        const amount = parseMoney(item.amount)
        if (amount === null && item.amount.trim() !== '') return wrong(item.amount)
        if (!amount) return { rows: [], items: [], problem: `Enter a price for ${name}` }
        items.push({ name, amount, memberIds: item.memberIds })
      }
      return finish(splitExpense(total, { method: 'itemised', items }), undefined, items)
    }
  }
}

interface TypedRow {
  memberId: string
  value: bigint
}

/** Reads one field per member. Empty fields are left out; "wrong" is the first text that is not a number. */
function readFields(fields: Record<string, string>, parse: (text: string) => bigint | null): { rows: TypedRow[]; wrong: string | null } {
  const rows: TypedRow[] = []
  for (const [memberId, text] of Object.entries(fields)) {
    if (text.trim() === '') continue
    const value = parse(text)
    if (value === null) return { rows: [], wrong: text }
    rows.push({ memberId, value })
  }
  return { rows, wrong: null }
}

const inputsOf = (rows: TypedRow[]) => new Map(rows.map((row) => [row.memberId, row.value]))

const notANumber = (text: string) => `“${text.trim()}” is not a number. Use a value like 250 or 250.50`

function problemText(problem: SplitProblem, currency: string, method?: SplitMethod): string {
  switch (problem.code) {
    case 'no_total':
      return 'Enter the amount'
    case 'no_members':
      return method === 'itemised' ? 'Add the items on the bill and choose who had them' : 'Choose at least one person'
    case 'amount_left':
      return problem.left > 0n
        ? `${formatMoney(problem.left, currency)} left to assign`
        : `${formatMoney(-problem.left, currency)} too much is assigned`
    case 'percent_left':
      return problem.left > 0n ? `${toMoneyInput(problem.left)}% left to assign` : `${toMoneyInput(-problem.left)}% too much is assigned`
    case 'items_unassigned':
      return `${formatMoney(problem.amount, currency)} left to assign: choose who had each item`
    case 'items_over_total':
      return `The items cost ${formatMoney(problem.amount, currency)} more than the total`
  }
}
