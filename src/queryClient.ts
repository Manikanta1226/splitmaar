import { MutationCache, QueryCache, QueryClient, type QueryKey } from '@tanstack/vue-query'
import { isUnreachable } from './api/errors'
import { requireConnection, setServerDown } from './connection'

const DAY = 24 * 60 * 60 * 1000

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => { if (isUnreachable(error)) setServerDown(true) },
    onSuccess: () => setServerDown(false),
  }),
  // Runs before every change, so that each form shows "You are offline" in its usual place.
  mutationCache: new MutationCache({ onMutate: requireConnection }),
  defaultOptions: {
    // Kept as long as the copy on the device, see deviceCache.ts.
    queries: { staleTime: 60_000, retry: 1, gcTime: 14 * DAY },
    // The library would otherwise hold a change back and send it by itself later.
    mutations: { networkMode: 'always' },
  },
})

/**
 * Call after a change: loads everything under these keys again. The library alone would settle for a
 * first load that is still under way, and the server may have answered that one before the change.
 */
export async function reload(...queryKeys: QueryKey[]): Promise<void> {
  await Promise.all(queryKeys.map(async (queryKey) => {
    await queryClient.cancelQueries({ queryKey, predicate: ({ state }) => state.data === undefined })
    await queryClient.invalidateQueries({ queryKey })
  }))
}
