import { onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { useAddExpense } from './useAddExpense'

/** The letters after G. */
const PLACES: Record<string, { title: string; to: string }> = {
  h: { title: 'Home', to: '/' },
  g: { title: 'Groups', to: '/groups' },
  f: { title: 'Friends', to: '/friends' },
  p: { title: 'Personal', to: '/personal' },
  i: { title: 'Insights', to: '/insights' },
  n: { title: 'Notifications', to: '/notifications' },
}

export const SHORTCUTS: { keys: string[]; title: string }[] = [
  { keys: ['N'], title: 'Add an expense' },
  { keys: ['/'], title: 'Search in this list' },
  ...Object.entries(PLACES).map(([key, { title }]) => ({ keys: ['G', key.toUpperCase()], title })),
  { keys: ['?'], title: 'Show this list' },
]

const KEY = 'shortcuts-off'
/** Single letters can get in the way of speech input, so they can be turned off. */
export const areShortcutsOn = ref(localStorage.getItem(KEY) === null)
export function turnShortcuts(on: boolean): void {
  areShortcutsOn.value = on
  if (on) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, '1')
}

/** Listens for as long as the app is open. "showHelp" opens the list of shortcuts. */
export function useShortcuts(showHelp: () => void): void {
  const session = useSessionStore()
  const route = useRoute()
  const router = useRouter()
  const add = useAddExpense()

  let lastG = 0
  function onKey(event: KeyboardEvent): void {
    if (!areShortcutsOn.value || !session.isSignedIn || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement
    // Not while someone types, in a dialog, or in the middle of a form.
    if (target.closest('input, textarea, select, [contenteditable], .v-overlay') || route.meta.focus || document.querySelector('.v-dialog.v-overlay--active')) return

    const key = event.key.toLowerCase()
    const place = event.timeStamp - lastG < 1500 ? PLACES[key] : undefined
    lastG = key === 'g' && !place ? event.timeStamp : 0
    if (place) void router.push(place.to)
    else if (key === 'n') add()
    else if (key === '?') showHelp()
    else if (key === '/') {
      const search = document.querySelector<HTMLInputElement>('input[type="search"]')
      if (!search) return
      search.focus()
    } else return
    event.preventDefault()
  }
  document.addEventListener('keydown', onKey)
  onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
}
