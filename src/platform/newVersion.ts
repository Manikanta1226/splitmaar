import { isNewer } from '@/domain/version'
import { isIos } from './install'
import { isNative } from './native'

// The Android app is a file on GitHub. No shop updates it, so the app looks for a new version itself.

const repo = import.meta.env.VITE_GITHUB_REPO
export const apkUrl = repo && `https://github.com/${repo}/releases/latest/download/splitmaar.apk`
/** Where the website offers the Android app. */
export const isApkOffered = Boolean(apkUrl) && !isNative && !isIos

const DAY = 24 * 60 * 60 * 1000
const CHECKED_KEY = 'splitmaar.version-checked'

/** The number of a newer version, if there is one. Asks GitHub at most once a day. */
export async function findNewVersion(): Promise<string | undefined> {
  if (!repo || Date.now() - Number(localStorage.getItem(CHECKED_KEY)) < DAY) return undefined
  const { App } = await import('@capacitor/app')
  const [{ version }, response] = await Promise.all([App.getInfo(), fetch(`https://api.github.com/repos/${repo}/releases/latest`)])
  if (!response.ok) return undefined
  localStorage.setItem(CHECKED_KEY, String(Date.now()))
  const { tag_name: latest } = (await response.json()) as { tag_name: string }
  return isNewer(latest, version) ? latest.replace(/^v/, '') : undefined
}

/** Its name changes with every version of the website. */
const mainScript = (page: Document) => page.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute('src')

/** Whether the website has another version than this page. */
export async function isOutdated(): Promise<boolean> {
  // With a question mark, because the service worker answers "/" with the copy on the device.
  const response = await fetch('/?newest', { cache: 'no-cache', signal: AbortSignal.timeout(3000) })
  const newest = mainScript(new DOMParser().parseFromString(await response.text(), 'text/html'))
  // The page of an error has none.
  return Boolean(newest) && newest !== mainScript(document)
}
