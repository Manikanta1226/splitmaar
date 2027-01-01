import type { User } from '@supabase/supabase-js'
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { savedUser, supabase } from '@/api/supabase'
import { clearDeviceCache, openDeviceCache } from '@/deviceCache'

export const useSessionStore = defineStore('session', () => {
  const user = shallowRef<User | null>(null)
  const userId = computed(() => user.value?.id)
  const isSignedIn = computed(() => user.value !== null)

  let markStarted: () => void
  const started = new Promise<void>((resolve) => (markStarted = resolve))
  // One after the other, because loading and clearing the data on this device take a moment.
  let changes = Promise.resolve()
  /** Settles once it is known who is signed in, and what this device saved for them is loaded. */
  const ready = async () => {
    await started
    await changes
  }

  function setUser(next: User | null): void {
    changes = changes.then(async () => {
      if (next?.id !== user.value?.id || !next) {
        // One person's data must never be shown to the next.
        if (user.value || !next) await clearDeviceCache()
        if (next) await openDeviceCache(next.id)
      }
      user.value = next
      markStarted()
    })
  }

  // The app opens at once for someone who was signed in, even without a connection. Not on the way
  // back from Google: that page has to wait until the code in its address has been exchanged.
  const known = savedUser()
  if (known && window.location.pathname !== '/auth/callback') setUser(known)

  // Only set state in this callback: calling Supabase from inside it can deadlock.
  supabase.auth.onAuthStateChange((event, session) => {
    setUser(session?.user ?? (event === 'INITIAL_SESSION' ? savedUser() : null))
  })

  return { user, userId, isSignedIn, ready }
})
