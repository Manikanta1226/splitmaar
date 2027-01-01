import { onlineManager } from '@tanstack/vue-query'
import { readonly, ref } from 'vue'

/** Same shape as an error from the database, so that every screen can show it. */
export const OFFLINE_ERROR = { code: 'OFFLINE' }

// The browser only knows that there is no network at all. A server that does not answer is noticed by the requests themselves.
onlineManager.setOnline(navigator.onLine)
const offline = ref(!navigator.onLine)
onlineManager.subscribe((online) => (offline.value = !online))
/** True while this device has no network. The app then only shows what it saved. */
export const isOffline = readonly(offline)

const unreachable = ref(false)
/** True after a request got no answer, until one does. */
export const isServerDown = readonly(unreachable)
export const setServerDown = (down: boolean): void => void (unreachable.value = down)

/** Nothing is saved for later: a change that arrives hours late could hit an expense that others have changed since. */
export function requireConnection(): void {
  if (offline.value) throw OFFLINE_ERROR
}
