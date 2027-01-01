import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { vibrate } from '@/platform/haptics'

interface Toast {
  text: string
  /** A button next to the text, such as Undo. */
  action?: { text: string; run: () => unknown }
}

export const useUiStore = defineStore('ui', () => {
  /** The short message at the bottom. It survives going to another screen, such as after saving. */
  const toast = shallowRef<Toast>()
  const showToast = (text: string, action?: Toast['action']): void => void (toast.value = { text, action })

  /** Counts the bursts of confetti, so that each starts anew. */
  const confetti = ref(0)
  const celebrate = (): void => {
    confetti.value++
    vibrate([12, 60, 12])
  }

  /** Asks where a new expense belongs. */
  const isAddOpen = ref(false)

  return { toast, showToast, confetti, celebrate, isAddOpen }
})
