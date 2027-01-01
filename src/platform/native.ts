import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** True in the Android app. False in every browser, also where the web app was installed from. */
export const isNative = Capacitor.isNativePlatform()

/** Where the website is, for links to other people. The pages of the Android app come from the phone itself. */
export const siteUrl = (isNative && import.meta.env.VITE_SITE_URL?.replace(/\/+$/, '')) || window.location.origin

/** What starts the addresses that only the Android app opens, see AndroidManifest.xml. */
export const APP_SCHEME = 'app.splitmaar.expenses'

/** Our own part of the Android app, see PhonePlugin.java. */
interface PhonePlugin {
  /** Whether an app on this phone opens such an address. */
  canOpen: (options: { url: string }) => Promise<{ value: boolean }>
  /** The user chooses where. The content is in Base64. */
  saveFile: (options: { name: string; type: string; content: string }) => Promise<void>
  /** From the share menu of another app. The photo is the path of a copy, or empty when it could not be read. */
  addListener: (event: 'shared', listener: (shared: { text: string; photo?: string }) => void) => Promise<PluginListenerHandle>
}
export const Phone = registerPlugin<PhonePlugin>('Phone')

/** Files go to the native side as text. */
export async function toBase64(file: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error!)
    reader.readAsDataURL(file)
  })
  return url.slice(url.indexOf(',') + 1)
}
