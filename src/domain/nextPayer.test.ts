import { describe, expect, it } from 'vitest'
import { nextPayer } from './nextPayer'

describe('nextPayer', () => {
  it('is whoever owes the most', () => {
    expect(nextPayer(['a', 'b', 'c'], new Map([['a', 500n], ['b', -100n], ['c', -400n]]))).toBe('c')
  })
  it('is always the same person when two owe as much', () => {
    expect(nextPayer(['c', 'b', 'a'], new Map([['a', 200n], ['b', -100n], ['c', -100n]]))).toBe('b')
  })
  it('is nobody while everyone is even, or for people who left', () => {
    expect(nextPayer(['a', 'b'], new Map([['a', 0n]]))).toBeUndefined()
    expect(nextPayer(['a'], new Map([['a', 10n], ['gone', -10n]]))).toBeUndefined()
    expect(nextPayer([], new Map())).toBeUndefined()
  })
})
