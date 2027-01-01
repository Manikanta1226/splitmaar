// Amounts are bigint minor units (paise). No floating point anywhere in this folder.

/** ₹100 crore: the same limit as the database. */
export const MAX_AMOUNT = 100_000_000_000n

export interface Share {
  memberId: string
  amount: bigint
}

export interface Weight {
  memberId: string
  weight: bigint
}

export const sum = (values: readonly bigint[]): bigint => values.reduce((total, value) => total + value, 0n)

/** The tie-break everywhere: plain text order of member ids, which matches uuid order in Postgres. */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Reads a typed amount such as "1,23,456.50". Returns null for anything unclear,
 * including "1,5", which could mean 1.5 or 15.
 */
export function parseMoney(input: string): bigint | null {
  const text = input.trim().replace(/^₹\s*/, '')
  const match = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})?(?:\.(\d{0,2}))?$/.exec(text)
  if (!match || !/\d/.test(text)) return null
  const rupees = BigInt((match[1] ?? '0').replaceAll(',', ''))
  const paise = BigInt((match[2] ?? '').padEnd(2, '0'))
  const amount = rupees * 100n + paise
  return amount > MAX_AMOUNT ? null : amount
}

/** The opposite of parseMoney, for filling a form: 25000n becomes "250" and 25050n "250.50". */
export function toMoneyInput(amount: bigint): string {
  const paise = amount % 100n
  return `${amount / 100n}${paise === 0n ? '' : `.${String(paise).padStart(2, '0')}`}`
}

const formatters = new Map<string, Intl.NumberFormat>()

function formatterFor(currency: string, digits: number): Intl.NumberFormat {
  const key = `${currency} ${digits}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
    formatters.set(key, formatter)
  }
  return formatter
}

/** ₹1,23,456.00 for rupees, $123,456.00 for other currencies. */
export function formatMoney(amount: bigint, currency: string): string {
  const size = amount < 0n ? -amount : amount
  const decimal = `${amount < 0n ? '-' : ''}${size / 100n}.${String(size % 100n).padStart(2, '0')}`
  // Passed as text, so the value is never turned into a floating point number.
  return formatterFor(currency, 2).format(decimal as `${number}`)
}

/** Without paise, rounded down. Only for advice such as "₹850 a day", never for an amount that someone owes. */
export function formatWhole(amount: bigint, currency: string): string {
  return amount > -100n && amount < 100n ? formatMoney(amount, currency) : formatterFor(currency, 0).format(amount / 100n)
}

/**
 * Divides total in proportion to the weights, to the exact paisa. Leftover paise go to
 * the largest remainders first, then to the smallest member id. The result keeps the
 * order of the input, and a member with weight 0 always gets 0.
 */
export function allocate(total: bigint, weights: readonly Weight[]): Share[] {
  const weightTotal = sum(weights.map((row) => row.weight))
  if (total < 0n || weights.some((row) => row.weight < 0n)) throw new RangeError('Amounts and weights cannot be negative')
  if (weightTotal === 0n) throw new RangeError('At least one weight must be above zero')
  if (new Set(weights.map((row) => row.memberId)).size !== weights.length) throw new RangeError('A member is listed twice')

  const rows = weights.map(({ memberId, weight }) => ({
    memberId,
    amount: (total * weight) / weightTotal,
    remainder: (total * weight) % weightTotal,
  }))
  let left = total - sum(rows.map((row) => row.amount))
  const byRemainder = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? compareIds(a.memberId, b.memberId) : a.remainder > b.remainder ? -1 : 1,
  )
  for (const row of byRemainder) {
    if (left === 0n) break
    row.amount += 1n
    left -= 1n
  }
  return rows.map(({ memberId, amount }) => ({ memberId, amount }))
}
