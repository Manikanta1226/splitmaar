import { useRoute, useRouter } from 'vue-router'
import { isOffline } from '@/connection'
import { useUiStore } from '@/stores/ui'
import { useGroups } from './useGroups'

/** Goes straight to the right form where that is clear, and asks elsewhere. */
export function useAddExpense() {
  const route = useRoute()
  const router = useRouter()
  const ui = useUiStore()
  const { groups, openGroups } = useGroups()

  return () => {
    if (isOffline.value) return ui.showToast('You are offline. Adding an expense needs a connection.')
    const groupId = route.params.groupId
    if (groupId && !groups.value?.find((group) => group.id === groupId)?.archived_at) return void router.push(`/groups/${String(groupId)}/expenses/new`)
    if (route.path.startsWith('/personal') || (groups.value && openGroups.value.length === 0)) return void router.push('/personal/new')
    ui.isAddOpen = true
  }
}
