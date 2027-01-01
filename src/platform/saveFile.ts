import { isNative, Phone, toBase64 } from './native'

/** Saves a file to the downloads of this device. The Android app asks where. */
export async function saveFile(name: string, content: Blob): Promise<void> {
  if (isNative) return Phone.saveFile({ name, type: content.type, content: await toBase64(content) })
  const url = URL.createObjectURL(content)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  // The browser has started reading it by then.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
