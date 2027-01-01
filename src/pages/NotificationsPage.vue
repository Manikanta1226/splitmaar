<script setup lang="ts">
import { mdiBellOutline } from '@mdi/js'
import { watch } from 'vue'
import { markRead } from '@/api/notifications'
import EmptyState from '@/components/EmptyState.vue'
import LoadError from '@/components/LoadError.vue'
import NotificationRow from '@/components/NotificationRow.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import ShowMore from '@/components/ShowMore.vue'
import { useNotifications } from '@/composables/useNotifications'
import { isOffline } from '@/connection'
import { reload } from '@/queryClient'

const { query: { error, isPending, refetch, hasNextPage, fetchNextPage, isFetching }, notifications } = useNotifications()

// Showing the list is reading it. The rows keep their "New" while the page is open, only the number on the bell goes.
watch([() => notifications.value?.[0], isOffline], async ([newest, offline]) => {
  if (!newest || offline) return
  try {
    await markRead({ upTo: newest.id })
    await reload(['groups'])
  } catch {
    // Not worth a message: the number stays until the next visit.
  }
}, { immediate: true })
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Notifications" parent="/" />
    <PageLoading v-if="isPending" />
    <LoadError v-else-if="!notifications" title="The notifications did not load" :error="error" @retry="refetch()" />
    <EmptyState
      v-else-if="notifications.length === 0" class="card" :icon="mdiBellOutline" title="All quiet"
      text="When friends add an expense, pay you or comment in your groups, you see it here." />
    <template v-else>
      <ul class="card rows">
        <li v-for="item in notifications" :key="item.id"><NotificationRow :item="item" /></li>
      </ul>
      <ShowMore v-if="hasNextPage" class="mt-4" :loading="isFetching" @click="fetchNextPage()" />
    </template>
  </div>
</template>
