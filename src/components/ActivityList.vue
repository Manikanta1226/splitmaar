<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { fetchActivityPage, type Activity } from '@/api/activity'
import { PAGE_SIZE } from '@/api/expenses'
import type { Group, Member } from '@/api/groups'
import { useUndo } from '@/composables/useUndo'
import { isOffline } from '@/connection'
import { activityLink, activityText } from '@/domain/activityText'
import { formatTime } from '@/domain/dates'
import { activityLook } from '@/labels'
import IconTile from './IconTile.vue'
import LoadError from './LoadError.vue'
import PageLoading from './PageLoading.vue'
import ShowMore from './ShowMore.vue'

const props = defineProps<{ group: Group; me: Member; nameOf: (memberId: string) => string }>()

const { data, error, isPending, refetch, hasNextPage, fetchNextPage, isFetching } = useInfiniteQuery({
  queryKey: computed(() => ['group', props.group.id, 'activity']),
  queryFn: ({ pageParam }) => fetchActivityPage(props.group.id, pageParam),
  initialPageParam: undefined as number | undefined,
  getNextPageParam: (page) => (page.length === PAGE_SIZE ? page.at(-1)?.id : undefined),
  staleTime: 0,
})
const entries = computed(() => data.value?.pages.flat() ?? [])

const textOf = (entry: Activity) => activityText(entry, { currency: props.group.currency, myId: props.me.id, nameOf: props.nameOf })

// Something that was deleted can come back, as long as that is the last thing that happened to it.
const { bringBack } = useUndo()
const busyId = ref<number>()
const isDeleted = (entry: Activity) =>
  (entry.action === 'expense_deleted' || entry.action === 'settlement_deleted') && entries.value.find((row) => row.entityId === entry.entityId)?.id === entry.id
async function restore(entry: Activity) {
  busyId.value = entry.id
  await bringBack(entry.action === 'expense_deleted' ? 'expense' : 'settlement', entry.entityId!, props.group.id)
  busyId.value = undefined
}

const linkOf = (entry: Activity) => activityLink(entry, props.group.id)
</script>

<template>
  <PageLoading v-if="isPending" />
  <LoadError v-else-if="!data" title="The activity did not load" :error="error" @retry="refetch()" />
  <template v-else>
    <ul class="card rows">
      <li v-for="entry in entries" :key="entry.id">
        <component :is="linkOf(entry) ? 'RouterLink' : 'div'" :to="linkOf(entry)" class="entry">
          <IconTile :icon="activityLook(entry.action).icon" :color="activityLook(entry.action).color" :size="40" />
          <span class="text">
            {{ textOf(entry) }}
            <span class="d-block small muted">{{ formatTime(entry.createdAt) }}</span>
          </span>
          <v-btn
            v-if="isDeleted(entry) && !group.archived_at" variant="tonal" color="primary" :disabled="isOffline" :loading="busyId === entry.id"
            :aria-label="`Bring back: ${textOf(entry)}`" @click="restore(entry)">
            Bring back
          </v-btn>
        </component>
      </li>
    </ul>
    <ShowMore v-if="hasNextPage" class="mt-4" :loading="isFetching" @click="fetchNextPage()" />
  </template>
</template>

<style scoped>
.entry {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 18px;
  color: inherit;
  text-decoration: none;
}

a.entry:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.text {
  flex: 1;
  min-width: 0;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
</style>
