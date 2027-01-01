import { onScopeDispose, watch } from 'vue'
import { watchGroup } from '@/api/realtime'
import { queryClient, reload } from '@/queryClient'
import { useUiStore } from '@/stores/ui'
import type { ActivityEntry } from '@/domain/activityText'
import { activityText } from '@/domain/activityText'
import type { Group } from '@/api/groups'
import { useSessionStore } from '@/stores/session'

/** While a group is on the screen, what others do appears at once. */
export function useLiveGroup(groupId: () => string): void {
  const session = useSessionStore()
  const ui = useUiStore()

  let timer: ReturnType<typeof setTimeout> | undefined
  /** Several changes in a row load the group once. */
  function refresh(): void {
    clearTimeout(timer)
    timer = setTimeout(() => {
      // Reloading now would cancel the next page that someone just asked for.
      const isPaging = queryClient.isFetching({ queryKey: ['group', groupId()], predicate: ({ state }) => Boolean(state.fetchMeta?.fetchMore) }) > 0
      if (isPaging) return refresh()
      void reload(['group', groupId()], ['groups'], ['friends'], ['personal', 'spending'], ['personal', 'days'], ['notifications'])
    }, 300)
  }

  function announce(entry: ActivityEntry): void {
    const group = queryClient.getQueryData<Group>(['group', groupId()])
    const members = group?.group_members ?? []
    const myId = members.find((member) => member.user_id === session.userId && !member.left_at)?.id
    // Someone who just joined is not in the loaded list yet.
    if (!group || entry.actorId === myId || !members.some((member) => member.id === entry.actorId)) return
    const nameOf = (id: string) => members.find((member) => member.id === id)?.display_name ?? 'Someone'
    ui.showToast(activityText(entry, { currency: group.currency, myId, nameOf }))
  }

  let stop: (() => void) | undefined
  watch(groupId, (id) => {
    stop?.()
    stop = watchGroup(id, {
      onEntry: (entry) => { refresh(); announce(entry) },
      // Catches what happened between loading the page and listening, and while the connection was gone.
      onConnected: refresh,
    })
  }, { immediate: true })
  onScopeDispose(() => {
    stop?.()
    clearTimeout(timer)
  })
}
