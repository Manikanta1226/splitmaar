import { persistQueryClientRestore, persistQueryClientSubscribe, type PersistedClient, type Persister } from '@tanstack/query-persist-client-core'
import type { Query } from '@tanstack/vue-query'
import { createStore, del, get, set } from 'idb-keyval'
import { isUnreachable } from './api/errors'
import { queryClient } from './queryClient'

// Keeps what was loaded on this device, so that the app opens at once and can be read
// without a connection. IndexedDB stores bigint as it is, which localStorage cannot.

const KEY = 'queries'
/** Raise this when the shape of cached data changes. An older copy is then thrown away. */
const FORMAT = '2'
const MAX_AGE = 14 * 24 * 60 * 60 * 1000

// Signed photo links, invites and one-time checks are left out: they are short-lived or not needed for reading.
const KEPT = ['groups', 'group', 'friends', 'personal', 'profile', 'default-categories', 'notifications']
function isKept({ queryKey, state }: Query): boolean {
  // A server that does not answer is no reason to forget what it said before.
  const isLoaded = state.status === 'success' || (state.data !== undefined && isUnreachable(state.error))
  if (!isLoaded || !KEPT.includes(String(queryKey[0]))) return false
  // Every search would add another list.
  return queryKey.every((part) => typeof part !== 'object' || part === null || Object.values(part).every((value) => value === undefined))
}

const store = createStore('splitmaar', 'cache')
let stop: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function persisterFor(userId: string): Persister {
  return {
    // One screen changes several queries. They are written together.
    persistClient: ({ clientState, ...client }) => {
      clearTimeout(timer)
      const queries = clientState.queries.map((query) => ({ ...query, state: { ...query.state, status: 'success', error: null } }))
      timer = setTimeout(() => void set(KEY, { ...client, clientState: { ...clientState, queries }, userId }, store).catch(() => undefined), 500)
    },
    restoreClient: async () => {
      const saved = await get<PersistedClient & { userId: string }>(KEY, store)
      if (saved?.userId === userId) return saved
      await del(KEY, store)
      return undefined
    },
    removeClient: () => del(KEY, store),
  }
}

/** Loads this person's saved data and keeps saving. A private window without storage simply starts empty. */
export async function openDeviceCache(userId: string): Promise<void> {
  stop?.()
  const options = { queryClient, persister: persisterFor(userId), buster: FORMAT }
  await persistQueryClientRestore({ ...options, maxAge: MAX_AGE }).catch(() => undefined)
  // Something to look at until the server has answered. The last change may not even be in it.
  await queryClient.invalidateQueries({ refetchType: 'none' })
  stop = persistQueryClientSubscribe({ ...options, dehydrateOptions: { shouldDehydrateQuery: isKept, shouldDehydrateMutation: () => false } })
}

/** One person's data must never be shown to the next, or stay behind after signing out. */
export async function clearDeviceCache(): Promise<void> {
  stop?.()
  stop = undefined
  clearTimeout(timer)
  queryClient.clear()
  await del(KEY, store).catch(() => undefined)
}
