// The database checks the same patterns.
const USERNAME = /^[a-z0-9_]{3,20}$/
const UPI_ID = /^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9]{1,49}$/

export function normaliseUsername(input: string): string {
  return input.trim().toLowerCase()
}

export function isValidUsername(username: string): boolean {
  return USERNAME.test(username)
}

export function isValidUpiId(upiId: string): boolean {
  return UPI_ID.test(upiId)
}
