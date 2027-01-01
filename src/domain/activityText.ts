import { formatMoney } from './money'

export interface ActivityEntry {
  actorId: string
  action: string
  entityId: string | null
  summary: Record<string, unknown>
}

export interface ActivityContext {
  currency: string
  myId: string | undefined
  nameOf: (memberId: string) => string
}

/** One line of the feed, such as: You edited “Dinner”: amount from ₹100.00 to ₹120.00. */
export function activityText(entry: ActivityEntry, { currency, myId, nameOf }: ActivityContext): string {
  const { action, summary } = entry
  const actor = entry.actorId === myId ? 'You' : nameOf(entry.actorId)
  const person = (id: unknown) => (id === myId ? 'you' : nameOf(String(id)))
  const other = person(entry.entityId)
  const title = `“${String(summary.description)}”`
  const money = (value: unknown) => formatMoney(BigInt(value as number), currency)

  switch (action) {
    case 'group_created':
      return `${actor} created the group`
    case 'group_updated':
      return `${actor} ${groupChanges(summary, money)}`
    case 'member_joined':
      return `${actor} joined`
    case 'member_left':
      return `${actor} left`
    case 'member_removed':
      return `${actor} removed ${other}`
    case 'guest_added':
      return `${actor} added ${other} as a guest`
    case 'guest_claimed':
      return `${actor} joined and took over a guest's place`
    case 'expense_added':
      return summary.repeats ? `${title} was added by itself (${money(summary.amount)})` : `${actor} added ${title} (${money(summary.amount)})`
    case 'expense_edited':
      return `${actor} edited ${title}: ${expenseChanges(summary, money)}`
    case 'expense_deleted':
      return `${actor} deleted ${title} (${money(summary.amount)})`
    case 'expense_restored':
      return `${actor} brought back ${title} (${money(summary.amount)})`
    case 'expenses_imported':
      return `${actor} imported ${String(summary.count)} ${summary.count === 1 ? 'record' : 'records'}`
    case 'repeat_started':
      return `${actor} made ${title} repeat every ${summary.frequency === 'weekly' ? 'week' : 'month'}`
    case 'repeat_stopped':
      return `${actor} stopped repeating ${title}`
    case 'reminder_sent':
      return `${actor} asked ${other} to settle up`
    case 'settlement_added':
      return `${actor} ${paymentText(entry, money, person)}${METHODS[String(summary.method)] ?? ''}`
    case 'settlement_deleted':
      return `${actor} deleted a payment of ${money(summary.amount)} from ${person(summary.from)} to ${person(summary.to)}`
    case 'settlement_restored':
      return `${actor} brought back a payment of ${money(summary.amount)} from ${person(summary.from)} to ${person(summary.to)}`
    case 'comment_added':
      return `${actor} commented on ${title}`
    default:
      return `${actor} made a change`
  }
}

const METHODS: Record<string, string> = { cash: ' in cash', upi: ' by UPI', bank: ' by bank transfer' }

function paymentText({ actorId, summary }: ActivityEntry, money: (value: unknown) => string, person: (id: unknown) => string): string {
  const amount = money(summary.amount)
  if (summary.from === actorId) return `paid ${person(summary.to)} ${amount}`
  if (summary.to === actorId) return `received ${amount} from ${person(summary.from)}`
  return `recorded that ${person(summary.from)} paid ${person(summary.to)} ${amount}`
}

function groupChanges(summary: Record<string, unknown>, money: (value: unknown) => string): string {
  const parts: string[] = []
  if ('name' in summary) parts.push(`renamed the group to “${String(summary.name)}”`)
  if ('type' in summary) parts.push(`changed the group type to ${String(summary.type)}`)
  if ('currency' in summary) parts.push(`changed the currency to ${String(summary.currency)}`)
  if ('simplify_debts' in summary) parts.push(`turned ${summary.simplify_debts ? 'on' : 'off'} simplified debts`)
  if ('budget' in summary) parts.push(summary.budget === null ? 'removed the budget' : `set the budget to ${money(summary.budget)}`)
  if ('usual_split' in summary) parts.push(summary.usual_split ? 'changed the usual split' : 'removed the usual split')
  if ('archived' in summary) parts.push(summary.archived ? 'archived the group' : 'brought the group back')
  return parts.join(', ')
}

const FIELD_NAMES: Record<string, string> = {
  spent_on: 'date',
  category: 'category',
  payers: 'who paid',
  splits: 'the split',
  method: 'the split',
  items: 'the items',
  receipt: 'the receipt',
  original: 'the exchange rate',
}

function expenseChanges(summary: Record<string, unknown>, money: (value: unknown) => string): string {
  const changed = summary.changed as string[]
  const parts: string[] = []
  if (changed.includes('description')) parts.push(`name from “${String(summary.old_description)}”`)
  if (changed.includes('amount')) parts.push(`amount from ${money(summary.old_amount)} to ${money(summary.amount)}`)
  for (const field of changed) {
    const name = FIELD_NAMES[field]
    if (name && !parts.includes(name)) parts.push(name)
  }
  return parts.join(', ')
}

/** The page that shows what an entry is about, or undefined when there is none, such as for something deleted. */
export function activityLink({ action, entityId }: ActivityEntry, groupId: string): string | undefined {
  if (['settlement_added', 'settlement_restored', 'reminder_sent'].includes(action)) return `/groups/${groupId}?tab=balances`
  if (action === 'expenses_imported') return `/groups/${groupId}`
  return ['expense_added', 'expense_edited', 'expense_restored', 'comment_added', 'repeat_started', 'repeat_stopped'].includes(action) ? `/groups/${groupId}/expenses/${entityId}` : undefined
}
