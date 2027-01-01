import { useQuery } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref } from 'vue'
import { createDueExpenses } from '@/api/personal'
import { localDate } from '@/domain/dates'
import { reload } from '@/queryClient'
import { useSessionStore } from '@/stores/session'

/** Creates the recurring expenses that are due, once a day, when the app opens or comes back to the front. */
export function useDueExpenses(): void {
  const session = useSessionStore()

  const today = ref(localDate())
  const updateToday = () => (today.value = localDate())
  document.addEventListener('visibilitychange', updateToday)
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', updateToday))

  useQuery({
    queryKey: computed(() => ['due-expenses', session.userId, today.value]),
    queryFn: async () => {
      const count = await createDueExpenses()
      // Bills of a group can be among them.
      if (count > 0) void reload(['personal'], ['groups'], ['group'], ['friends'], ['notifications'])
      return count
    },
    enabled: () => session.isSignedIn,
    staleTime: Infinity,
  })
}
