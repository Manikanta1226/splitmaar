<script setup lang="ts">
import { mdiArrowDown, mdiArrowUp } from '@mdi/js'
import { useCategories } from '@/composables/useCategories'
import { formatMoney } from '@/domain/money'
import type { CategoryChange } from '@/domain/outlook'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'

// Where the most changed since the month before. The arrow and the words say the direction, not a colour.
defineProps<{ changes: CategoryChange[]; currency: string }>()
const { nameOfCategory, lookOfCategory } = useCategories()
const size = (amount: bigint) => (amount < 0n ? -amount : amount)
</script>

<template>
  <ul class="changes">
    <li v-for="change in changes" :key="change.categoryId">
      <ListRow :title="nameOfCategory(change.categoryId)">
        <template #start><IconTile :icon="lookOfCategory(change.categoryId).icon" :color="lookOfCategory(change.categoryId).color" /></template>
        <span class="money">{{ formatMoney(change.now, currency) }}</span>, was <span class="money">{{ formatMoney(change.before, currency) }}</span>
        <template #end>
          <strong class="money"><v-icon :icon="change.difference > 0n ? mdiArrowUp : mdiArrowDown" size="18" /> {{ formatMoney(size(change.difference), currency) }}</strong>
          <span class="small muted d-block">{{ change.difference > 0n ? 'more' : 'less' }}</span>
        </template>
      </ListRow>
    </li>
  </ul>
</template>

<style scoped>
.changes {
  list-style: none;
  padding: 0;
  margin: 4px -12px -8px;
}
</style>
