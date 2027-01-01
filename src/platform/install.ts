import { ref } from 'vue'

// Installing the web app on a phone or a computer. Chrome and Edge offer it through an
// event, which can come before any screen is open. Safari has only its share menu.

interface InstallEvent extends Event {
  prompt: () => Promise<unknown>
}

const offer = ref<InstallEvent>()
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  offer.value = event as InstallEvent
})
window.addEventListener('appinstalled', () => (offer.value = undefined))

export const installOffer = offer
/** The browser accepts each offer once, and makes a new one if the user said no. */
export async function install(): Promise<void> {
  const event = offer.value
  offer.value = undefined
  await event?.prompt()
}

/** True when it already runs in its own window. */
export const isInstalled = window.matchMedia('(display-mode: standalone)').matches
export const isIos = /iPhone|iPad/.test(navigator.userAgent)
