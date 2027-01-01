import { isNative, toBase64 } from './native'
import { saveFile } from './saveFile'

export const canShare = isNative || typeof navigator.share === 'function'

/** Opens the share sheet of the phone, where people pick WhatsApp and so on. */
export async function share(data: { title: string; text?: string; url?: string }): Promise<void> {
  if (isNative) return shareFromApp(data)
  await shareFromBrowser(data)
}

/** Shares a picture where the device can, and saves it otherwise. */
export async function sharePicture(name: string, title: string, picture: Blob): Promise<'shared' | 'saved'> {
  if (isNative) {
    const { Directory, Filesystem } = await import('@capacitor/filesystem')
    // Other apps may read this folder, see file_paths.xml.
    const { uri } = await Filesystem.writeFile({ path: `shared/${name}`, data: await toBase64(picture), directory: Directory.Cache, recursive: true })
    await shareFromApp({ title, files: [uri] })
    return 'shared'
  }
  const files = [new File([picture], name, { type: picture.type })]
  if (canShare && navigator.canShare?.({ files })) {
    await shareFromBrowser({ title, files })
    return 'shared'
  }
  await saveFile(name, picture)
  return 'saved'
}

// Closing the sheet is an error for both, but not for us.

async function shareFromBrowser(data: ShareData): Promise<void> {
  try {
    await navigator.share(data)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
  }
}

async function shareFromApp(data: { title: string; text?: string; url?: string; files?: string[] }): Promise<void> {
  const { Share } = await import('@capacitor/share')
  try {
    await Share.share(data)
  } catch (error) {
    if ((error as Error).message !== 'Share canceled') throw error
  }
}
