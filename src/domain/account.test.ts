import { describe, expect, it } from 'vitest'
import { isValidUpiId, isValidUsername, normaliseUsername } from './account'

describe('usernames', () => {
  it('ignores case and surrounding spaces', () => {
    expect(normaliseUsername('  Ravi_01 ')).toBe('ravi_01')
  })

  it.each(['abc', 'ravi_01', 'a'.repeat(20)])('accepts %s', (name) => {
    expect(isValidUsername(name)).toBe(true)
  })

  it.each(['', 'ab', 'a'.repeat(21), 'Ravi', 'ra vi', 'ravi@gmail.com', 'ravi.k', 'रवि'])('refuses "%s"', (name) => {
    expect(isValidUsername(name)).toBe(false)
  })
})

describe('UPI IDs', () => {
  it.each(['ravi@okaxis', '9876543210@ybl', 'ravi.k-1@upi'])('accepts %s', (id) => {
    expect(isValidUpiId(id)).toBe(true)
  })

  it.each(['', 'ravi', '@upi', 'ravi@', 'ravi@gmail.com', 'ra vi@upi', 'ravi@upi&am=1'])('refuses "%s"', (id) => {
    expect(isValidUpiId(id)).toBe(false)
  })
})
