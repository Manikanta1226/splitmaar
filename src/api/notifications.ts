import type { ActivityEntry } from '@/domain/activityText'
import { PAGE_SIZE } from './expenses'
import { supabase } from './supabase'

export type Notification = Awaited<ReturnType<typeof fetchNotificationPage>>[number]

/** What other people did in the user's groups, newest first. Pass the last id of the page before to get the next one. */
export async function fetchNotificationPage(beforeId?: number) {
  const { data, error } = await supabase.rpc('my_notifications', { p_before_id: beforeId })
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    currency: row.currency,
    myId: row.my_member_id,
    actorAvatar: row.actor_avatar as string | null,
    names: row.names as Record<string, string>,
    isUnread: row.is_unread,
    createdAt: row.created_at,
    actorId: row.actor_member_id,
    action: row.action,
    entityId: row.entity_id,
    summary: row.summary as Record<string, unknown>,
  } satisfies ActivityEntry & Record<string, unknown>))
}
export const hasNextNotifications = (page: Notification[]): number | undefined => (page.length === PAGE_SIZE ? page.at(-1)?.id : undefined)

/** Marks one group, or everything up to the given entry, as read. */
export async function markRead(target: { groupId: string } | { upTo: number }): Promise<void> {
  const { error } = await supabase.rpc('mark_read', 'groupId' in target ? { p_group_id: target.groupId } : { p_up_to: target.upTo })
  if (error) throw error
}
