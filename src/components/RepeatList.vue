<script setup lang="ts">
import { mdiPauseCircle, mdiRepeat } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { toMessage } from '@/api/errors'
import type { Group } from '@/api/groups'
import { fetchRepeats, stopRepeating, type Repeat } from '@/api/repeats'
import { useCategories } from '@/composables/useCategories'
import { isOffline } from '@/connection'
import { formatDate } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { FREQUENCIES } from '@/labels'
import { useUiStore } from '@/stores/ui'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'

// The bills of a group that come back. Shows nothing when there are none.
const props = defineProps<{ group: Group }>()
const emit = defineEmits<{ changed: [] }>()
const ui = useUiStore()
const { lookOfCategory } = useCategories()

const { data } = useQuery({
  queryKey: computed(() => ['group', props.group.id, 'repeats']),
  queryFn: () => fetchRepeats(props.group.id),
  enabled: () => !props.group.archived_at,
  staleTime: 0,
})
const repeats = computed(() => data.value ?? [])
const paused = computed(() => repeats.value.filter((row) => row.isPaused))
const summary = computed(() => {
  const [next] = repeats.value.filter((row) => !row.isPaused)
  return next ? `next is ${next.description} on ${formatDate(next.nextOn)}` : 'waiting'
})

const stop = useMutation({
  mutationFn: (row: Repeat) => stopRepeating(row.expenseId),
  onSuccess: () => {
    ui.showToast('It no longer repeats')
    emit('changed')
  },
  onError: (cause) => ui.showToast(toMessage(cause)),
})
</script>

<template>
  <div v-if="repeats.length > 0" class="stack">
    <v-alert v-for="row in paused" :key="row.id" type="warning" :icon="mdiPauseCircle">
      “{{ row.description }}” is waiting, because someone on it has left the group. Add it again without them, then stop this one.
      <div class="actions mt-2">
        <v-btn variant="tonal" :to="`/groups/${group.id}/expenses/new?copy=${row.expenseId}`">Add it again</v-btn>
        <v-btn variant="text" :disabled="isOffline" :loading="stop.isPending.value" @click="stop.mutate(row)">Stop this one</v-btn>
      </div>
    </v-alert>
    <details class="card repeats">
      <summary>
        <v-icon :icon="mdiRepeat" size="20" />
        <span><strong>{{ repeats.length }} repeating {{ repeats.length === 1 ? 'bill' : 'bills' }}</strong>, {{ summary }}</span>
      </summary>
      <ul class="rows">
        <li v-for="row in repeats" :key="row.id">
          <ListRow :title="row.description" :to="row.isDeleted ? undefined : `/groups/${group.id}/expenses/${row.expenseId}`">
            <template #start><IconTile :icon="lookOfCategory(row.categoryId).icon" :color="lookOfCategory(row.categoryId).color" /></template>
            {{ FREQUENCIES[row.frequency] }} · {{ row.isPaused ? 'Waiting' : `Next on ${formatDate(row.nextOn)}` }}
            <template #end>
              <strong class="money d-block">{{ formatMoney(row.amount, row.currency) }}</strong>
              <v-btn v-if="row.isDeleted" variant="tonal" size="small" :disabled="isOffline" :aria-label="`Stop repeating ${row.description}`" @click="stop.mutate(row)">Stop</v-btn>
            </template>
          </ListRow>
        </li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.repeats summary {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  padding: 10px 20px;
  border-radius: var(--radius);
  line-height: 1.35;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.repeats summary > span {
  min-width: 0;
}

.repeats summary .v-icon {
  color: rgb(var(--v-theme-primary));
}
</style>
