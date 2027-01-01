export interface UpiPayment {
  upiId: string
  name: string
  amount: bigint
  note: string
}

/**
 * A link that opens a UPI app with everything filled in. The same text as a QR code can
 * be scanned with any UPI app. Follows NPCI's "UPI Linking Specifications": spaces are
 * %20, and the app must not let the payer change an amount that comes with the link.
 * "tr" and "mc" are left out, because they are for merchants.
 */
export function upiLink({ upiId, name, amount, note }: UpiPayment): string {
  const rupees = `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`
  // Some apps refuse notes with symbols in them.
  const plainNote = note.replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim().slice(0, 50).trim() || 'Splitmaar'
  // The UPI ID was checked when it was saved, and holds nothing that needs encoding.
  return `upi://pay?pa=${upiId}&pn=${encodeURIComponent(name)}&am=${rupees}&cu=INR&tn=${encodeURIComponent(plainNote)}`
}
