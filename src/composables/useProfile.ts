import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchProfile } from '@/api/profile'
import { useSessionStore } from '@/stores/session'

/** The signed-in user's own profile. */
export function useProfile() {
  const session = useSessionStore()
  const profileKey = computed(() => ['profile', session.userId])
  const profileQuery = useQuery({
    queryKey: profileKey,
    queryFn: () => fetchProfile(session.userId!),
    enabled: () => session.isSignedIn,
  })
  return { profileKey, profileQuery, profile: profileQuery.data }
}
