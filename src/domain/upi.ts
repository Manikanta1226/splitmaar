/** NPCI's limit for paying a person by a picture of a QR code. The camera and a UPI ID have no such limit. */
export const MAX_BY_PICTURE = 200_000n

export interface UpiPayment {
  upiId: string
  name: string
  amount: bigint
  note: string
}

/**
 * The text of a QR code that any UPI app can scan, with everything filled in. Opened as a
 * link it does not work: UPI apps have to refuse links for payments between people (clause
 * 7.9 of NPCI's UPI Consolidated Circular). Follows NPCI's "UPI Linking Specifications":
 * spaces are %20, and the app must not let the payer change the amount. "tr" and "mc" are
 * left out, because they are for merchants.
 */
export function upiLink({ upiId, name, amount, note }: UpiPayment): string {
  const rupees = `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`
  // Some apps refuse notes with symbols in them.
  const plainNote = note.replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim().slice(0, 50).trim() || 'Splitmaar'
  // The UPI ID was checked when it was saved, and holds nothing that needs encoding.
  return `upi://pay?pa=${upiId}&pn=${encodeURIComponent(name)}&am=${rupees}&cu=INR&tn=${encodeURIComponent(plainNote)}`
}
