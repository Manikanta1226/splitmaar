import { describe, expect, it } from 'vitest'
import { isNewer } from './version'

describe('a newer version', () => {
  it.each([['v1.0.1', '1.0.0'], ['1.10.0', '1.9.9'], ['2.0.0', '1.99.99'], ['1.0.10', '1.0.9']])('%s is newer than %s', (a, b) => {
    expect(isNewer(a, b)).toBe(true)
    expect(isNewer(b, a)).toBe(false)
  })
  it.each([['1.0.0', 'v1.0.0'], ['nightly', '1.0.0'], ['1.1', '1.0.0'], ['1.1.0', ''], ['1.1.0-beta', '1.0.0']])('%s does not count as newer than %s', (a, b) => {
    expect(isNewer(a, b)).toBe(false)
  })
})
