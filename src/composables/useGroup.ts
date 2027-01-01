import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { fetchGroup, type Member } from '@/api/groups'
import { reload } from '@/queryClient'
import { useSessionStore } from '@/stores/session'

/** A group with its members. Everything cached about one group has a key that starts with ['group', id]. */
export function useGroup(groupId: MaybeRefOrGetter<string>) {
  const session = useSessionStore()

  const groupQuery = useQuery({
    queryKey: computed(() => ['group', toValue(groupId)]),
    queryFn: () => fetchGroup(toValue(groupId)),
    // Other people change this too, so every visit asks again.
    staleTime: 0,
  })
  const group = groupQuery.data
  const members = computed<Member[]>(() => group.value?.group_members ?? [])
  const activeMembers = computed(() => members.value.filter((member) => !member.left_at))
  const me = computed(() => activeMembers.value.find((member) => member.user_id === session.userId))

  function nameOf(memberId: string): string {
    if (memberId === me.value?.id) return 'You'
    const member = members.value.find(({ id }) => id === memberId)
    if (!member) return 'Someone'
    return member.left_at ? `${member.display_name} (left)` : member.display_name
  }

  /** Call after changing anything in the group. */
  const refreshGroup = (): Promise<void> => reload(['group', toValue(groupId)], ['groups'], ['friends'])

  return { groupQuery, group, members, activeMembers, me, nameOf, refreshGroup }
}
