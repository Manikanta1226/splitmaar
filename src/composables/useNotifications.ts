import { useInfiniteQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchNotificationPage, hasNextNotifications, type Notification } from '@/api/notifications'
import { activityLink, activityText } from '@/domain/activityText'
import { useSessionStore } from '@/stores/session'

export function useNotifications() {
  const session = useSessionStore()
  const query = useInfiniteQuery({
    queryKey: ['notifications'],
    queryFn: ({ pageParam }) => fetchNotificationPage(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: hasNextNotifications,
    enabled: () => session.isSignedIn,
    staleTime: 0,
  })
  const notifications = computed(() => query.data.value?.pages.flat())
  return { query, notifications }
}

export const notificationText = (item: Notification): string =>
  activityText(item, { currency: item.currency, myId: item.myId, nameOf: (id) => item.names[id] ?? 'Someone' })

/** To the expense or the payment, or to the group for everything else. */
export const notificationLink = (item: Notification): string => activityLink(item, item.groupId) ?? `/groups/${item.groupId}`
