import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchGroups } from '@/api/groups'
import { useSessionStore } from '@/stores/session'

/** The user's groups, with their balance and what they have not read yet. */
export function useGroups() {
  const session = useSessionStore()
  const groupsQuery = useQuery({ queryKey: ['groups'], queryFn: fetchGroups, enabled: () => session.isSignedIn, staleTime: 0 })
  const groups = groupsQuery.data
  return {
    groupsQuery,
    groups,
    openGroups: computed(() => groups.value?.filter((group) => !group.archived_at) ?? []),
    unreadCount: computed(() => groups.value?.reduce((count, group) => count + group.unread, 0) ?? 0),
  }
}
