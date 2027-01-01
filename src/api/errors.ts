const MESSAGES: Record<string, string> = {
  // Supabase Auth
  invalid_credentials: 'Wrong username, email or password.',
  otp_expired: 'That code is wrong or has expired.',
  email_address_invalid: 'That email address does not look right.',
  email_address_not_authorized: 'Email sign-up is not set up yet. Continue with Google instead.',
  over_email_send_rate_limit: 'Wait a minute before asking for another code.',
  weak_password: 'Choose a stronger password.',
  same_password: 'The new password must be different from the current one.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  identity_already_exists: 'That Google account is already used by another Splitmaar account.',
  session_expired: 'Your session has ended. Sign in again.',
  // Raised by our own database functions
  SK001: 'This expense was changed by someone else, or on another device, while you had it open.',
  SK002: 'This group is archived. The owner can bring it back from the group settings.',
  SK003: 'Only the owner of the group can do that.',
  SK004: 'This balance is not zero yet. Settle up first.',
  SK005: 'This would change the balance of someone who has left the group, so it was not saved.',
  SK006: 'This invite is not valid. It may have expired or been stopped. Ask for a new one.',
  SK007: 'You are or were already in this group, so you cannot take over a guest. Ask for a normal invite.',
  SK008: 'The currency cannot change once the group has an expense or a payment.',
  SK009: 'This expense was deleted.',
  SK010: 'This payment was already recorded with other details. Close this and look at the recorded payments.',
  SK011: 'You already reminded them today.',
  SK012: 'They owe nothing in this group any more.',
  SK429: 'Too many attempts. Wait 15 minutes, or use Google or “Forgot password?”.',
  // Raised in the app itself, see connection.ts
  OFFLINE: 'You are offline. This needs a connection.',
  // Postgres
  '23505': 'That name is already used.',
  '42501': 'You do not have access to do that.',
  '23514': 'Some of the details are not valid. Check them and try again.',
}

/** True when a page's own file could not be downloaded, for example because a newer version was deployed. */
export function isPageLoadError(error: unknown): boolean {
  const { message } = (error ?? {}) as { message?: string }
  return /dynamically imported module|importing a module script failed|unable to preload css/i.test(message ?? '')
}

/** True when no answer came back: no connection, or the server is down or paused. */
export function isUnreachable(error: unknown): boolean {
  const { message } = (error ?? {}) as { message?: string }
  // AbortError: supabase.ts gives up after a while.
  return /failed to fetch|networkerror|load failed|fetch failed|aborterror/i.test(message ?? '')
}

/** Turns any thrown value into a sentence that can be shown to the user. */
export function toMessage(error: unknown): string {
  const { code } = (error ?? {}) as { code?: string }
  const known = code ? MESSAGES[code] : undefined
  if (known) return known

  if (isPageLoadError(error)) return 'The next page did not load. Refresh to continue.'

  if (isUnreachable(error)) return 'The server cannot be reached. Check your connection and try again in a few minutes.'
  return 'Something went wrong. Please try again.'
}
