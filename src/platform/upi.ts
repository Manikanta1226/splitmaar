import { encode } from 'uqr'
import { computed, ref } from 'vue'
import type { Settlement } from '@/api/settlements'
import { isNative, Phone, toBase64, type UpiApp } from './native'

/** UPI apps are on phones. On a computer the QR code is the way to pay. */
export const isPhone = isNative || window.matchMedia('(pointer: coarse)').matches

/** The UPI apps on this phone. Empty in a browser, which does not tell. */
export const upiApps = ref<UpiApp[]>([])
if (isNative) void Phone.upiApps().then(({ apps }) => (upiApps.value = apps))

/** Opens it the way its icon does, so without a payment. */
export const openApp = ({ id }: UpiApp) => Phone.openApp({ id })

/**
 * The one app that is known to open the payment, filled in, when it gets a picture of the QR
 * code. PhonePe takes pictures too, but as a photo for a chat.
 */
export const googlePay = computed(() => upiApps.value.find(({ id }) => id === 'com.google.android.apps.nbu.paisa.user'))

/** Hands a picture of the QR code to the app, as the share menu does. */
export async function payByPicture({ id }: UpiApp, link: string): Promise<void> {
  const { data, size } = encode(link, { border: 4 })
  const cell = 16
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size * cell
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#000'
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) context.fillRect(x * cell, y * cell, cell, cell) }))
  const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!picture) throw new Error('No picture')
  await Phone.sendPicture({ id, content: await toBase64(picture) })
}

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
