import { parseRate } from '@/domain/exchange'

/**
 * How much one unit of a currency is worth in another, as the central banks publish it. Frankfurter
 * is free and needs no key. It gets nothing but the two currency codes, and the date of an old expense.
 */
export async function lookUpRate(from: string, to: string, date?: string): Promise<{ rate: bigint; date: string }> {
  const day = date ? `?date=${date}` : ''
  const response = await fetch(`https://api.frankfurter.dev/v2/rate/${from}/${to}${day}`, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer', credentials: 'omit' })
  if (!response.ok) throw new Error('No rate')
  const answer = (await response.json()) as { date: string; rate: number }
  const rate = parseRate(answer.rate.toFixed(6))
  if (rate === null) throw new Error('No rate')
  return { rate, date: answer.date }
}
