<script setup lang="ts">
import { fetchGroup, type fetchGroups } from '@/api/groups'
import { formatMoney } from '@/domain/money'
import { GROUP_TYPES } from '@/labels'
import { queryClient } from '@/queryClient'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'

const props = defineProps<{ group: Awaited<ReturnType<typeof fetchGroups>>[number] }>()
/** Starts to load while the finger is still down. */
const loadAhead = () => queryClient.prefetchQuery({ queryKey: ['group', props.group.id], queryFn: () => fetchGroup(props.group.id), staleTime: 5000 })
</script>

<template>
  <ListRow :title="group.name" :to="`/groups/${group.id}`" @pointerdown="loadAhead">
    <template #start><IconTile :icon="GROUP_TYPES[group.type].icon" :color="GROUP_TYPES[group.type].color" :size="48" /></template>
    {{ group.memberCount }} {{ group.memberCount === 1 ? 'person' : 'people' }} <span v-if="group.unread > 0" class="pill news">{{ group.unread }} new</span>
    <template #end>
      <span v-if="group.balance === 0n" class="small muted">Settled up</span>
      <span v-else class="d-grid">
        <span class="small muted d-block">{{ group.balance > 0n ? 'You are owed' : 'You owe' }}</span>
        <strong class="money" :class="group.balance > 0n ? 'text-success' : 'text-error'">
          {{ formatMoney(group.balance > 0n ? group.balance : -group.balance, group.currency) }}
        </strong>
      </span>
    </template>
  </ListRow>
</template>

<style scoped>
.news {
  padding-block: 0;
  font-size: 0.8125rem;
  color: rgb(var(--v-theme-on-accent));
  background: rgb(var(--v-theme-accent));
}
</style>
