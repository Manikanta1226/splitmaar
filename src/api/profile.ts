import type { Database } from './database.types'
import { removeFiles } from './files'
import { compressImage } from './image'
import { supabase } from './supabase'

const COLUMNS = 'id, username, display_name, avatar, default_currency, upi_id'

export type CurrencyCode = Database['public']['Enums']['currency_code']
export type Profile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'username' | 'display_name' | 'avatar' | 'default_currency' | 'upi_id'
>
export type ProfileChanges = Partial<Omit<Profile, 'id'>>

export async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select(COLUMNS).eq('id', userId).single()
  if (error) throw error
  return data
}

export async function updateProfile(userId: string, changes: ProfileChanges): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').update(changes).eq('id', userId).select(COLUMNS).single()
  if (error) throw error
  return data
}

/** An avatar is either a Google picture URL or a path in the avatars bucket. */
export function avatarUrl(avatar: string | null): string | undefined {
  if (!avatar) return undefined
  if (avatar.startsWith('https://')) return avatar
  return supabase.storage.from('avatars').getPublicUrl(avatar).data.publicUrl
}

export async function replaceAvatar(profile: Profile, file: Blob): Promise<Profile> {
  const image = await compressImage(file, { maxSide: 256, maxBytes: 50_000 })
  const extension = image.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${profile.id}/${crypto.randomUUID()}.${extension}`

  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, image, { contentType: image.type, cacheControl: '31536000' })
  if (error) throw error

  const updated = await updateProfile(profile.id, { avatar: path })
  await removeFiles('avatars', profile.id, path)
  return updated
}

export async function removeAvatar(profile: Profile): Promise<Profile> {
  const updated = await updateProfile(profile.id, { avatar: null })
  await removeFiles('avatars', profile.id)
  return updated
}

export async function deleteAccount(userId: string): Promise<void> {
  // Files are not removed with the account, so they go first.
  await removeFiles('avatars', userId)
  const { error } = await supabase.rpc('delete_my_account')
  if (error) throw error
}
