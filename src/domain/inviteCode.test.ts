import { describe, expect, it } from 'vitest'
import { parseInviteCode } from './inviteCode'

describe('parseInviteCode', () => {
  it.each([
    'ABCDEFGHJ2',
    ' abcde fghj2 ',
    'ABCDE-FGHJ2',
    'http://localhost:5173/join/ABCDEFGHJ2',
    'Join Goa on Splitmaar:\nhttps://example.com/join/ABCDEFGHJ2',
  ])('finds the code in %s', (text) => expect(parseInviteCode(text)).toBe('ABCDEFGHJ2'))

  it.each(['', 'ABC', 'ABCDEFGHJ23', 'https://example.com/ABCDEFGHJ2', 'ABCDEFGH/2'])('refuses %s', (text) =>
    expect(parseInviteCode(text)).toBeNull(),
  )
})
