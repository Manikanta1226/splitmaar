<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchActivityPage } from '@/api/activity'
import type { Group, Member } from '@/api/groups'
import { activityText } from '@/domain/activityText'
import { formatTime } from '@/domain/dates'

// Who changed what on one expense. Left out while there is nothing but the first line.
const props = defineProps<{ group: Group; me: Member; expenseId: string; nameOf: (memberId: string) => string }>()

const { data } = useQuery({
  queryKey: computed(() => ['group', props.group.id, 'history', props.expenseId]),
  queryFn: () => fetchActivityPage(props.group.id, undefined, props.expenseId),
  staleTime: 0,
})
const entries = computed(() => data.value?.filter(({ action }) => action !== 'comment_added') ?? [])
</script>

<template>
  <section v-if="entries.length > 1" class="card pad">
    <h2 class="mb-2">History</h2>
    <ol class="history">
      <li v-for="entry in entries" :key="entry.id">
        {{ activityText(entry, { currency: group.currency, myId: me.id, nameOf }) }}
        <span class="d-block small muted">{{ formatTime(entry.createdAt) }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.history {
  list-style: none;
  padding: 0;
}

li {
  position: relative;
  padding: 6px 0 10px 22px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

li::before {
  content: '';
  position: absolute;
  left: 2px;
  top: 13px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
}

li + li::after {
  content: '';
  position: absolute;
  left: 6px;
  top: -14px;
  height: 23px;
  border-left: 1px solid var(--line);
}
</style>
