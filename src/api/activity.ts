import type { ActivityEntry } from '@/domain/activityText'
import { PAGE_SIZE } from './expenses'
import { supabase } from './supabase'

export interface Activity extends ActivityEntry {
  id: number
  createdAt: string
}

/** The newest first. Pass the last id of the page before to get the next one. With an entity: only what happened to that. */
export async function fetchActivityPage(groupId: string, beforeId?: number, entityId?: string): Promise<Activity[]> {
  let query = supabase
    .from('activity_log')
    .select('id, actor_member_id, action, entity_id, summary, created_at')
    .eq('group_id', groupId)
    .order('id', { ascending: false })
    .limit(PAGE_SIZE)
  if (beforeId !== undefined) query = query.lt('id', beforeId)
  if (entityId) query = query.eq('entity_id', entityId)
  const { data, error } = await query
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    actorId: row.actor_member_id,
    action: row.action,
    entityId: row.entity_id,
    summary: row.summary as Record<string, unknown>,
    createdAt: row.created_at,
  }))
}
