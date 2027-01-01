import { App } from '@capacitor/app'
import type { Router } from 'vue-router'
import { pathOfLink } from '@/domain/appLink'
import { useUiStore } from '@/stores/ui'
import { APP_SCHEME, Phone, siteUrl } from './native'
import { keepSharedPhoto } from './sharedPhoto'

/** What Android tells the app. main.ts loads this only there. */
export function connectToPhone(router: Router): void {
  // An invite link, the way back from Google, or a long press on the icon.
  void App.addListener('appUrlOpen', ({ url }) => {
    const path = pathOfLink(url, [`${APP_SCHEME}://`, `${siteUrl}/`])
    if (path) void router.push(path)
  })

  // The number makes the second photo in a row a new page too.
  void Phone.addListener('shared', ({ text, photo }) => {
    if (photo) keepSharedPhoto(photo)
    if (photo === '') useUiStore().showToast('The photo could not be read. Save it on your phone first, and choose it here.')
    void router.push({ path: '/add', query: { ...(text && { text }), ...(photo && { photo: '1' }), at: Date.now() } })
  })

  void App.addListener('backButton', () => {
    // Menus and windows close first, as with the Escape key on a computer.
    if (document.querySelector('.v-overlay--active:not(.v-snackbar):not(.v-tooltip)')) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    } else if (['/', '/login'].includes(router.currentRoute.value.path)) {
      void App.minimizeApp()
    } else if (window.history.state?.back) {
      router.back()
    } else {
      void router.replace('/')
    }
  })
}
