import { supabase } from './supabase'

/** Deletes everything in a storage folder, except the one file to keep. */
export async function removeFiles(bucketName: 'avatars' | 'receipts', folder: string, keepPath?: string | null): Promise<void> {
  const bucket = supabase.storage.from(bucketName)
  const { data, error } = await bucket.list(folder)
  if (error) throw error
  const paths = data.map((file) => `${folder}/${file.name}`).filter((path) => path !== keepPath)
  if (paths.length === 0) return
  const { error: removeError } = await bucket.remove(paths)
  if (removeError) throw removeError
}
