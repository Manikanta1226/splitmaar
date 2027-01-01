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

const GOOGLE_PAY = 'com.google.android.apps.nbu.paisa.user'

/** The website cannot open one app. On an Android phone it opens the share menu, and the user chooses Google Pay there. */
export const isChosenByUser = !isNative && /Android/.test(navigator.userAgent)
  && (navigator.canShare?.({ files: [new File([], 'upi-qr-code.png', { type: 'image/png' })] }) ?? false)

/**
 * The one app that is known to open the payment, filled in, when it gets a picture of the QR
 * code. PhonePe takes pictures too, but as a photo for a chat.
 */
export const googlePay = computed(() => (isChosenByUser ? { id: GOOGLE_PAY, name: 'Google Pay' } : upiApps.value.find(({ id }) => id === GOOGLE_PAY)))

/** Hands a picture of the QR code to Google Pay. False when the user closed the share menu. */
export async function payByPicture(link: string): Promise<boolean> {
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
  if (isNative) await Phone.sendPicture({ id: GOOGLE_PAY, content: await toBase64(picture) })
  else {
    try {
      await navigator.share({ files: [new File([picture], 'upi-qr-code.png', { type: 'image/png' })] })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false
      throw error
    }
  }
  return true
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
