// An expense abroad: what was paid there, times the rate, is what counts in the group.

const RATE_UNIT = 1_000_000n

/** Reads "2.43" as millionths. Null for anything else, or for zero. */
export function parseRate(input: string): bigint | null {
  const match = /^(\d{0,6})(?:\.(\d{0,6}))?$/.exec(input.trim())
  if (!match || !/\d/.test(input)) return null
  const rate = BigInt(match[1] || '0') * RATE_UNIT + BigInt((match[2] ?? '').padEnd(6, '0'))
  return rate > 0n ? rate : null
}

/** 2430000n becomes "2.43". */
export function rateText(rate: bigint): string {
  const part = String(rate % RATE_UNIT).padStart(6, '0').replace(/0+$/, '')
  return `${rate / RATE_UNIT}${part && `.${part}`}`
}

/** Rounded to the nearest paisa, and half a paisa up. The database works out the same and refuses anything else. */
export const convert = (original: bigint, rate: bigint): bigint => (original * rate + RATE_UNIT / 2n) / RATE_UNIT

/** What was really paid, when that was in another currency than the group's. */
export interface OriginalAmount {
  currency: string
  amount: bigint
  rate: bigint
}

/** Where people from India travel most, then the rest. The first ones are offered on top. */
export const TRAVEL_CURRENCIES: Record<string, string> = {
  USD: 'US dollar', EUR: 'Euro', AED: 'UAE dirham', THB: 'Thai baht', SGD: 'Singapore dollar', GBP: 'British pound', IDR: 'Indonesian rupiah',
  VND: 'Vietnamese dong', MYR: 'Malaysian ringgit', LKR: 'Sri Lankan rupee', NPR: 'Nepalese rupee', BTN: 'Bhutanese ngultrum', MVR: 'Maldivian rufiyaa',
  JPY: 'Japanese yen', AUD: 'Australian dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', CNY: 'Chinese yuan', HKD: 'Hong Kong dollar',
  KRW: 'South Korean won', NZD: 'New Zealand dollar', PHP: 'Philippine peso', QAR: 'Qatari riyal', SAR: 'Saudi riyal', KES: 'Kenyan shilling',
  ZAR: 'South African rand', TRY: 'Turkish lira', RUB: 'Russian rouble', GEL: 'Georgian lari', KZT: 'Kazakhstani tenge', INR: 'Indian rupee',
}
