import { Capacitor } from '@capacitor/core'
import { isNative } from './native'

/** The path of the photo that the Android app was given, see android.ts. */
let photoOfApp: string | undefined
export const keepSharedPhoto = (path: string): void => void (photoOfApp = path)

/** The photo that Android's share menu handed over. It is taken once. In a browser it comes from public/share-target.js. */
export async function takeSharedPhoto(): Promise<Blob | undefined> {
  if (isNative) {
    const path = photoOfApp
    photoOfApp = undefined
    return path ? (await fetch(Capacitor.convertFileSrc(path))).blob() : undefined
  }
  if (!('caches' in window)) return undefined
  const cache = await caches.open('shared')
  const response = await cache.match('/shared-photo')
  await cache.delete('/shared-photo')
  return response?.blob()
}
