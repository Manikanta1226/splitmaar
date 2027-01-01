import { createClient, type User } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. See .env.example.')
}

/** The name the library would choose by itself. Written out, because savedUser() reads it. */
const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`

/** The gateway in front answers for a server that is down, and with 540 for a paused free project. */
const NOBODY_HOME = [502, 503, 504, 540]
const fetchFromServer: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  // The library would hide the status, and the screen could not say what is wrong.
  if (NOBODY_HOME.includes(response.status)) throw new TypeError('Failed to fetch')
  return response
}

export const supabase = createClient<Database>(url, key, {
  global: { fetch: fetchFromServer },
  // queryClient.ts already tries again. Both together would keep people waiting for 15 seconds before the error shows.
  db: { retry: false, timeout: 15_000 },
  // PKCE: the redirect carries a one-time code that is useless without this browser's secret.
  auth: { flowType: 'pkce', detectSessionInUrl: true, storageKey },
})

/**
 * Who is signed in on this device, without asking the server. The library reports nobody
 * when an old session cannot be renewed for lack of a connection, although it keeps it.
 * This only decides what to show: the server checks the token of every request itself.
 */
export function savedUser(): User | null {
  try {
    const { user } = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as { user?: User }
    return user?.id ? user : null
  } catch {
    return null
  }
}
