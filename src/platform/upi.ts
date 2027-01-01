import type { Settlement } from '@/api/settlements'
import { isNative, Phone, type UpiApp } from './native'

export type { UpiApp }

/** UPI apps are on phones. On a computer the QR code is the way to pay. */
export const isPhone = isNative || window.matchMedia('(pointer: coarse)').matches

/** A browser does not tell which apps are on the phone. */
export const findUpiApps = async (): Promise<UpiApp[]> => (isNative ? (await Phone.upiApps()).apps : [])

/** Opens it the way its icon does, so without a payment. */
export const openApp = ({ id }: UpiApp) => Phone.openApp({ id })

/** A payment to a friend can settle several groups. */
export type PendingPayment = Settlement & { groupId?: string }

// A phone may close this app while the user is in the UPI app. The payment is kept on
// the device until they say whether it went through. The key is the member who pays, or
// the friend who is paid.
const keyOf = (id: string) => `splitmaar.upi-payment.${id}`

export function savePendingPayments(id: string, payments: PendingPayment[]): void {
  localStorage.setItem(keyOf(id), JSON.stringify(payments.map((payment) => ({ ...payment, amount: String(payment.amount) }))))
}

export function readPendingPayments(id: string): PendingPayment[] | undefined {
  const saved = localStorage.getItem(keyOf(id))
  if (!saved) return undefined
  // An older version of the app kept a single payment.
  const payments = [JSON.parse(saved)].flat() as (PendingPayment & { amount: string })[]
  return payments.map((payment) => ({ ...payment, amount: BigInt(payment.amount) }))
}

export function clearPendingPayments(id: string): void {
  localStorage.removeItem(keyOf(id))
}
