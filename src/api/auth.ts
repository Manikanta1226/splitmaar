import { APP_SCHEME, isNative } from '@/platform/native'
import { supabase } from './supabase'

/**
 * A browser goes to Google and comes back to a page of ours. The Android app must not show Google's page
 * itself: Google refuses that. It opens the browser of the phone, and the last address there opens the app again.
 */
const google = {
  provider: 'google' as const,
  options: { redirectTo: `${isNative ? `${APP_SCHEME}:/` : window.location.origin}/auth/callback`, skipBrowserRedirect: isNative },
}
async function openGoogle({ data, error }: { data: { url: string | null }; error: Error | null }): Promise<void> {
  if (error) throw error
  if (!isNative || !data.url) return
  const { Browser } = await import('@capacitor/browser')
  await Browser.open({ url: data.url })
}

export const signInWithGoogle = async (): Promise<void> => openGoogle(await supabase.auth.signInWithOAuth(google))
export const linkGoogle = async (): Promise<void> => openGoogle(await supabase.auth.linkIdentity(google))

/** The end of both. In a browser, the library does this by itself when the page loads. */
export async function finishGoogle(code: string): Promise<void> {
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) throw error
}

/** Accepts a username or an email address. */
export async function signIn(login: string, password: string): Promise<void> {
  const email = login.includes('@') ? login.trim() : await emailForUsername(login, password)
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

async function emailForUsername(username: string, password: string): Promise<string> {
  const { data, error } = await supabase.rpc('login_email', { p_username: username, p_password: password })
  if (error) throw error
  if (!data) throw { code: 'invalid_credentials' }
  return data
}

export type CodePurpose = 'create' | 'reset'

/**
 * Emails a one-time code. For 'reset', an unknown address gives no error, so this
 * does not reveal who has an account.
 */
export async function sendCode(purpose: CodePurpose, email: string): Promise<void> {
  const { error } =
    purpose === 'create' ? await supabase.auth.signInWithOtp({ email }) : await supabase.auth.resetPasswordForEmail(email)
  if (error) throw error
}

/** Signs the user in. They choose a password next. */
export async function verifyCode(purpose: CodePurpose, email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: purpose === 'create' ? 'email' : 'recovery' })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  // "local" signs out this device only, and works offline.
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw error
}

/** Also signs out every other device, in case someone else knew the old password. */
export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  // Choosing the current password again is not a problem worth stopping for.
  if (error && error.code !== 'same_password') throw error
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' })
  if (signOutError) throw signOutError
}

export async function isGoogleLinked(): Promise<boolean> {
  const { data, error } = await supabase.auth.getUserIdentities()
  if (error) throw error
  return data.identities.some((identity) => identity.provider === 'google')
}
