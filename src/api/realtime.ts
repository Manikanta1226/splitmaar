import type { ActivityEntry } from '@/domain/activityText'
import type { Database } from './database.types'
import { supabase } from './supabase'

type Row = Database['public']['Tables']['activity_log']['Row']

interface Listener {
  onEntry: (entry: ActivityEntry) => void
  /** From now on nothing is missed. Called again after each interruption. */
  onConnected: () => void
}

/**
 * Listens to the activity feed of one group: every change in a group adds a line to it.
 * The server checks the same access rules as for reading, so only members hear anything.
 * Returns a function that stops listening.
 */
export function watchGroup(groupId: string, { onEntry, onConnected }: Listener): () => void {
  const channel = supabase
    // Two tabs or a quick return to the same group must not share one channel.
    // "wait": it otherwise counts as subscribed a moment before the server really sends changes.
    .channel(`group:${groupId}:${crypto.randomUUID()}`, { config: { postgres_changes_options: { wait: true } } })
    .on<Row>('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log', filter: `group_id=eq.${groupId}` }, ({ new: row }) =>
      onEntry({ actorId: row.actor_member_id, action: row.action, entityId: row.entity_id, summary: row.summary as Record<string, unknown> }))
    .subscribe((status) => { if (status === 'SUBSCRIBED') onConnected() })
  return () => void supabase.removeChannel(channel)
}
