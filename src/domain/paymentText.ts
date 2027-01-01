import { isRealDate, monthNumber } from './dates'
import { MAX_AMOUNT } from './money'

// Reads a message from a bank or a UPI app, or the text on a screenshot of one. Every bank
// writes them differently, so this looks for the parts they have in common.

export interface PaymentText {
  amount: bigint | null
  description: string
  date: string
  method: 'upi' | 'card' | 'cash' | 'bank' | null
  notExpense: 'income' | 'secret' | null
}

const MONEY = String.raw`(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)`
const DATE_PATTERNS: [RegExp, (match: RegExpExecArray) => [year: string, month: number, day: string]][] = [
  [/\b(20\d\d)-(\d\d)-(\d\d)/, (m) => [m[1]!, Number(m[2]), m[3]!]],
  [/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)\b/, (m) => [m[3]!, Number(m[2]), m[1]!]],
  [/\b(\d{1,2})[- ]?([a-z]{3})[a-z]*[-, ]{0,2}(20\d\d|\d\d)\b/i, (m) => [m[3]!, monthNumber(m[2]!), m[1]!]],
  [/\b([a-z]{3})[a-z]* (\d{1,2}), (20\d\d)\b/i, (m) => [m[3]!, monthNumber(m[1]!), m[2]!]],
]

/** Null when the text is not about a payment, such as "Dinner 1200 with Bala". */
export function readPaymentText(input: string, today: string): PaymentText | null {
  const text = input.replace(/[^\S\n]+/g, ' ').trim()
  const isPayment =
    /\b(?:debited|credited|withdrawn|spent (?:on|using|from)|txn|transaction|sent rs|paid to|trf to|transferred|received (?:rs|inr|₹)|otp|one[- ]time password)\b/i.test(text) &&
    /\b(?:a\/c|ac|acct|account|card|upi|vpa|ref|bank|otp|one[- ]time password|txn|transaction|google pay|gpay|phonepe|paytm)\b/i.test(text)
  if (!isPayment) return null

  const nothing = { amount: null, description: '', date: today, method: null }
  if (/\b(?:otp|one[- ]time password)\b/i.test(text) && !/\b(?:debited|has been sent|spent on)\b/i.test(text)) return { ...nothing, notExpense: 'secret' }
  // "Your account is debited; SWIGGY credited" is money that went out.
  const wentOut = /\b(?:debited|spent|sent|withdrawn|paid|trf to|transferred to|purchase)\b/i.test(text)
  if (!wentOut && /\b(?:credited|received|refund|deposited)\b/i.test(text)) return { ...nothing, notExpense: 'income' }

  return { amount: readAmount(text), description: readMerchant(text), date: readDate(text, today) ?? today, method: readMethod(text), notExpense: null }
}

function readAmount(text: string): bigint | null {
  const candidates = [...text.matchAll(new RegExp(MONEY, 'gi')), ...text.matchAll(/\bdebited (?:by|for|with) ([\d,]+(?:\.\d{1,2})?)/gi)]
  for (const match of candidates.sort((a, b) => a.index - b.index)) {
    // The balance and the card limit are money too, but not this payment.
    if (/(?:bal(?:ance)?|avl|available|limit|lmt|outstanding|due)\b[^.;\n]{0,18}$/i.test(text.slice(0, match.index))) continue
    const [whole = '', part = ''] = match[1]!.replaceAll(',', '').split('.')
    if (whole === '') continue
    const amount = BigInt(whole) * 100n + BigInt(part.padEnd(2, '0'))
    if (amount > 0n && amount <= MAX_AMOUNT) return amount
  }
  return null
}

/** The first date in the text that exists, is not in the future and not older than two years. */
export function readDate(text: string, today: string): string | null {
  for (const [pattern, read] of DATE_PATTERNS) {
    for (const match of text.matchAll(new RegExp(pattern, `${pattern.flags}g`))) {
      const [year, month, day] = read(match)
      const date = `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
      if (isRealDate(date) && date <= today && Number(date.slice(0, 4)) >= Number(today.slice(0, 4)) - 2) return date
    }
  }
  return null
}

function readMethod(text: string): PaymentText['method'] {
  if (/\bwithdrawn\b|\batm\b/i.test(text)) return 'cash'
  if (/\bcard\b/i.test(text) && !/\b(?:upi|vpa)\b/i.test(text)) return 'card'
  if (/\bupi\b|\bvpa\b|@[a-z]{2,}|google pay|gpay|phonepe|paytm/i.test(text)) return 'upi'
  if (/\bcard\b/i.test(text)) return 'card'
  return 'bank'
}

const END = String.raw`(?=\s+(?:on|from|ref(?:no)?|upi|via|using|avl|if|for)\b|\s*[(;\n]|\.(?:\s|$)|,|$)`
const MERCHANT_PATTERNS = [
  /\bupi\/p2[ma]\/\d+\/([^/\n]+)/i,
  /[;.]\s*([^;.\n]{2,40}?) credited\b/i,
  new RegExp(String.raw`\btrf to\s+(.+?)${END}`, 'i'),
  new RegExp(String.raw`\bto vpa\s+(.+?)${END}`, 'i'),
  new RegExp(String.raw`\bpaid to\s+(.+?)${END}`, 'i'),
  new RegExp(String.raw`\bat\s+(?!\d)(.+?)${END}`, 'i'),
  new RegExp(String.raw`\bon\s+\d{1,2}[-/ ]?\w{2,3}[-/ ]?\d{2,4}\s+(?:on|at)\s+(.+?)${END}`, 'i'),
  new RegExp(String.raw`(?:^|\s)to:?\s+(?!your|a\/c|ac\b|acct|account|block|report|know)(.+?)${END}`, 'i'),
]

function readMerchant(text: string): string {
  if (/\bwithdrawn\b/i.test(text)) return 'Cash withdrawal'
  for (const pattern of MERCHANT_PATTERNS) {
    const name = cleanName(pattern.exec(text)?.[1] ?? '')
    if (name) return name
  }
  return ''
}

/** "swiggy.stores@icici" becomes "Swiggy Stores". A number or a QR code is no name. */
export function cleanName(raw: string): string {
  const address = /^([\w.-]+)@[a-z]+/i.exec(raw.trim())
  const words = (address ? address[1]!.split(/[._-]+/) : raw.trim().split(/\s+/))
    .filter((word) => !/\d{3,}/.test(word) && !/^(?:paytmqr\w*|q\d+|bharatpe\w*|mr|mrs|ms|m\/s|vpa|pvt|ltd|limited|private)$/i.test(word))
  const isShouting = words.join('') === words.join('').toUpperCase()
  return words
    .map((word) => (isShouting || address ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word))
    .join(' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')
    .slice(0, 60)
}
