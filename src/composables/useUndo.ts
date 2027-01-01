import { toMessage } from '@/api/errors'
import { restoreExpense } from '@/api/expenses'
import { restoreSettlement } from '@/api/settlements'
import { requireConnection } from '@/connection'
import { reload } from '@/queryClient'
import { useUiStore } from '@/stores/ui'

/** Deleting something shows a short message with "Undo". Later, "Bring back" in the activity feed does the same. */
export function useUndo() {
  const ui = useUiStore()

  /** groupId: left out for a personal expense. */
  async function bringBack(kind: 'expense' | 'settlement', id: string, groupId?: string): Promise<void> {
    try {
      requireConnection()
      await (kind === 'expense' ? restoreExpense(id) : restoreSettlement(id))
      ui.showToast(kind === 'expense' ? 'The expense is back' : 'The payment is back')
      await reload(...(groupId ? [['group', groupId], ['groups'], ['friends'], ['personal', 'spending'], ['personal', 'days']] : [['personal']]))
    } catch (cause) {
      ui.showToast(toMessage(cause))
    }
  }

  function offerUndo(kind: 'expense' | 'settlement', id: string, groupId?: string): void {
    ui.showToast(kind === 'expense' ? 'Expense deleted' : 'Payment deleted', { text: 'Undo', run: () => bringBack(kind, id, groupId) })
  }
  return { bringBack, offerUndo }
}
