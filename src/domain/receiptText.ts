import { MAX_AMOUNT, sum } from './money'
import { readDate } from './paymentText'

// Finds the shop, the date, the total and the items in the text of a photographed bill. Text
// recognition makes mistakes, so all of this is only a proposal that the user checks.

export interface ReceiptItem {
  name: string
  amount: bigint
}

export interface Receipt {
  shop: string
  date: string | null
  total: bigint | null
  /** Only when they fit into the total. */
  items: ReceiptItem[]
}

/** "1,234.50", "1.234,50", "450.00" or "450" at the end of a line. Letters that look like digits are common there. */
const AMOUNT = String.raw`((?:\d{1,3}(?:[,.]\d{2,3})+|\d+)(?:[.,]\d{2})?|\d+)`
const TOTALS = [
  /\b(?:grand|net|final)\s*(?:total|amount|amt|payable)|\b(?:amount|amt|total|bill)\s*(?:payable|due|to\s*pay)|\bto\s*pay\b|\bbill\s*(?:total|amount|amt)|\btotal\s*(?:payable|bill)/i,
  /\btotal\b/i,
]
const NO_TOTAL = /sub\s*-?\s*total|total\s*(?:qty|quantity|items?|pcs|savings?|saved|discount|disc|tax|gst|cgst|sgst|vat|before)|\btaxable\b/i
const NO_ITEM =
  /total|\btax|gst|\bvat\b|\bcess\b|service|round|discount|\bdisc\b|coupon|\bcash\b|\bcard\b|\bupi\b|change|tender|\bpaid\b|balance|invoice|\bbill\b|receipt|table|\bdate\b|\btime\b|phone|\btel\b|mobile|\bmob\b|\bqty\b|amount|\btip\b|charge|saving|\bmrp\b|token|order|cashier|counter|fssai|\bpin\b|\broad\b|street|nagar|thank|visit|\bgrams?\b\s*$/i
const NO_SHOP = /invoice|receipt|\bbill\b|\bdate\b|\btime\b|phone|\btel\b|\bmob|gst|fssai|\bcin\b|order|token|table|welcome|original|duplicate|copy|www\.|@|\broad\b|street|nagar|floor|\bpin\b/i

export function readReceipt(text: string, today: string): Receipt {
  const lines = text.split('\n').map((line) => line.replace(/[|_~*=]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const total = readTotal(lines)
  const items = readItems(lines)
  const fits = items.length > 1 && total !== null && sum(items.map((item) => item.amount)) <= total
  return { shop: readShop(lines), date: readDate(text, today), total, items: fits ? items : [] }
}

function toAmount(text: string): bigint | null {
  // The last point or comma with two digits after it is the decimal one.
  const match = /^(.*?)(?:[.,](\d{2}))?$/.exec(text)!
  const whole = match[1]!.replace(/[.,]/g, '')
  if (!/^\d{1,9}$/.test(whole)) return null
  const amount = BigInt(whole) * 100n + BigInt(match[2] ?? '0')
  return amount > 0n && amount <= MAX_AMOUNT ? amount : null
}

const amountsIn = (line: string): bigint[] =>
  [...line.matchAll(new RegExp(String.raw`(?<![\d.,/:-])${AMOUNT}(?![\d%/:]|[.,-]\d)`, 'g'))].flatMap((match) => toAmount(match[1]!) ?? [])

function readTotal(lines: string[]): bigint | null {
  for (const words of TOTALS) {
    // The one that counts is near the end, after the taxes.
    for (let index = lines.length - 1; index >= 0; index--) {
      const line = lines[index]!
      const label = words.exec(line)
      if (!label || NO_TOTAL.test(line)) continue
      const amount = amountsIn(line.slice(label.index)).at(-1) ?? (/\d/.test(lines[index + 1] ?? '') && !/[a-z]{3}/i.test(lines[index + 1]!) ? amountsIn(lines[index + 1]!).at(-1) : undefined)
      if (amount !== undefined) return amount
    }
  }
  // Without such a word, the largest number with paise.
  const withPaise = lines.flatMap((line) => (/[.,]\d{2}(?!\d)/.test(line) ? amountsIn(line) : []))
  return withPaise.reduce<bigint | null>((most, amount) => (most === null || amount > most ? amount : most), null)
}

function readItems(lines: string[]): ReceiptItem[] {
  const line = new RegExp(String.raw`^(?:\d{1,2}[.)]?\s+)?(\D*?[a-z]{3}.*?)\s+(?:(?:x\s*)?\d+(?:[.,]\d+)?\s*(?:x|@|nos?|pcs?|kg|g)?\s+)*(?:rs\.?\s*|₹\s*)?${AMOUNT}\s*(?:/-)?$`, 'i')
  return lines.flatMap((text) => {
    if (NO_ITEM.test(text)) return []
    const match = line.exec(text)
    const amount = match && toAmount(match[2]!)
    if (!amount) return []
    const name = match[1]!.replace(/^[^\p{L}]+|[^\p{L}\p{N})]+$/gu, '').replace(/\s+x?\d+$/i, '')
    return name.length >= 3 ? [{ name: tidy(name), amount }] : []
  })
}

function readShop(lines: string[]): string {
  const line = lines.slice(0, 6).find((text) => (text.match(/\p{L}/gu)?.length ?? 0) >= 4 && (text.match(/\d/g)?.length ?? 0) < 4 && !NO_SHOP.test(text))
  return line ? tidy(line.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')) : ''
}

/** Bills are printed in capitals. */
const tidy = (text: string): string =>
  (text === text.toUpperCase() ? text.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (letter) => letter.toUpperCase()) : text).slice(0, 60)
