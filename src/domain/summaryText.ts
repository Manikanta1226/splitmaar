import type { Transfer } from './balances'
import { formatMoney } from './money'

export interface GroupSummary {
  groupName: string
  currency: string
  /** What is still to be paid. */
  payments: readonly Transfer[]
  /** Real names, because everyone reads the same text. */
  nameOf: (memberId: string) => string
}

/** A message for the group chat. WhatsApp shows *text* in bold. */
export function summaryText({ groupName, currency, payments, nameOf }: GroupSummary): string {
  const title = `*${groupName.replaceAll('*', '')}* on Splitmaar`
  if (payments.length === 0) return `${title}\nEveryone is settled up.`
  const lines = payments.map(({ fromMemberId, toMemberId, amount }) =>
    `• ${nameOf(fromMemberId)} pays ${nameOf(toMemberId)} ${formatMoney(amount, currency)}`)
  return [title, 'To settle up:', ...lines].join('\n')
}

export interface MoneyRequest {
  /** The person who is asked. */
  name: string
  amount: bigint
  currency: string
  /** Left out for several groups at once. */
  groupName?: string
  upiId?: string | null
}

/** A friendly message to one person. */
export function requestText({ name, amount, currency, groupName, upiId }: MoneyRequest): string {
  const what = groupName ? `For “${groupName.replaceAll('*', '')}”` : 'For what we shared'
  const lines = [`Hi ${name.split(' ')[0]}! ${what}, you owe me *${formatMoney(amount, currency)}*.`]
  // UPI works only for rupees.
  if (upiId && currency === 'INR') lines.push(`You can pay me by UPI: ${upiId}`)
  return [...lines, 'Sent from Splitmaar'].join('\n')
}
