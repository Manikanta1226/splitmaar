/** Finds the code in a typed code or a pasted invite link. Null when there is none. */
export function parseInviteCode(text: string): string | null {
  const code = text.trim().replace(/^[\s\S]*\/join\//, '').replace(/[\s-]/g, '').toUpperCase()
  return /^[A-Z0-9]{10}$/.test(code) ? code : null
}
