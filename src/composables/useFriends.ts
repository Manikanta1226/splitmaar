import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchCircles } from '@/api/friends'
import { friendsOf } from '@/domain/friends'
import { useSessionStore } from '@/stores/session'

/** Everyone the user shares a group with, and what is open between them in all groups. */
export function useFriends() {
  const session = useSessionStore()
  const circlesQuery = useQuery({ queryKey: ['friends'], queryFn: fetchCircles, enabled: () => session.isSignedIn, staleTime: 0 })
  const circles = circlesQuery.data
  return { circlesQuery, circles, friends: computed(() => circles.value && friendsOf(circles.value)) }
}
