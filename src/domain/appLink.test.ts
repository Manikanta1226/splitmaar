import { describe, expect, it } from 'vitest'
import { pathOfLink } from './appLink'

const STARTS = ['app.splitmaar.expenses://', 'https://split.example/']

describe('the page that an address means', () => {
  it('reads the addresses of the app itself', () => {
    expect(pathOfLink('app.splitmaar.expenses://auth/callback?code=1-2&x=%2F', STARTS)).toBe('/auth/callback?code=1-2&x=%2F')
    expect(pathOfLink('app.splitmaar.expenses://add', STARTS)).toBe('/add')
  })
  it('reads the addresses of the website', () => {
    expect(pathOfLink('https://split.example/join/ABCDEFGH23', STARTS)).toBe('/join/ABCDEFGH23')
    expect(pathOfLink('https://split.example/', STARTS)).toBe('/')
  })
  it.each(['https://split.example.evil.com/join/A', 'https://other.example/join/A', 'http://split.example/join/A', 'app.splitmaar.other://add', ''])(
    'refuses %j', (address) => expect(pathOfLink(address, STARTS)).toBeNull(),
  )
  it.each(['https://split.example//evil.com', 'app.splitmaar.expenses:///\\evil.com'])('never leads to another website: %j', (address) => {
    expect(pathOfLink(address, STARTS)).toBe('/evil.com')
  })
})
