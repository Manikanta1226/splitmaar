import { describe, expect, it } from 'vitest'
import { isUnreachable, toMessage } from './errors'

describe('toMessage', () => {
  it('explains known codes', () => {
    expect(toMessage({ code: 'invalid_credentials', message: 'x' })).toBe('Wrong username, email or password.')
  })

  it.each([
    new TypeError('Failed to fetch'),
    { message: 'TypeError: NetworkError when attempting to fetch resource.' },
    { message: 'AbortError: signal is aborted without reason', code: '' },
  ])('says when the server is unreachable', (error) => {
    expect(toMessage(error)).toMatch(/cannot be reached/)
    expect(isUnreachable(error)).toBe(true)
  })

  it('tells being offline apart from a server that does not answer', () => {
    expect(toMessage({ code: 'OFFLINE' })).toBe('You are offline. This needs a connection.')
    expect(isUnreachable({ code: 'OFFLINE' })).toBe(false)
  })

  it.each([{ status: 400 }, { status: 500 }, { code: '42501', message: 'permission denied' }, undefined])('an answer with an error is still an answer', (error) => {
    expect(isUnreachable(error)).toBe(false)
  })

  it.each([
    // Chrome, Firefox, Safari
    new TypeError('Failed to fetch dynamically imported module: http://localhost/assets/ProfilePage.js'),
    new TypeError('error loading dynamically imported module: http://localhost/assets/ProfilePage.js'),
    new TypeError('Importing a module script failed.'),
    new Error('Unable to preload CSS for /assets/ProfilePage.css'),
  ])('does not blame the server when a page file is missing', (error) => {
    expect(toMessage(error)).toMatch(/page did not load/)
  })

  it.each([undefined, null, 'boom', new Error('column "x" does not exist')])('hides technical details', (error) => {
    expect(toMessage(error)).toBe('Something went wrong. Please try again.')
  })
})
