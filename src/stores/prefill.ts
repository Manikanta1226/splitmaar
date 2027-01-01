import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import type { BillItem } from '@/domain/expenseDraft'
import type { QuickMethod } from '@/domain/quickAdd'

/** What a typed line, a pasted message or a photo of a bill already says about a new expense. */
export interface Prefill {
  amount?: bigint | null
  /** Only when it was said. */
  currency?: string | null
  description?: string
  spentOn?: string
  categoryId?: string
  method?: QuickMethod | null
  payerId?: string
  /** Null means everyone. */
  included?: string[] | null
  items?: Omit<BillItem, 'memberIds'>[]
  receipt?: Blob
}

/** Hands a prefill to the next form. It is not in the address, because it can hold a photo. */
export const usePrefillStore = defineStore('prefill', () => {
  const next = shallowRef<Prefill>()
  /** Only the first form gets it. */
  function take(): Prefill | undefined {
    const prefill = next.value
    next.value = undefined
    return prefill
  }
  return { next, take }
})
