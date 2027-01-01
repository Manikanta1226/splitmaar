<script setup lang="ts">
import { computed } from 'vue'
import { useCategories } from '@/composables/useCategories'
import { formatMoney, sum } from '@/domain/money'
import { percentOf, type CategoryTotal } from '@/domain/spending'
import IconTile from './IconTile.vue'

// One bar for each category, the largest first and as wide as the space allows.
const props = defineProps<{
  rows: CategoryTotal[]
  currency: string
  /** Where the name of a category leads to. */
  link?: (categoryId: string) => string
}>()
const { nameOfCategory, lookOfCategory } = useCategories()
const total = computed(() => sum(props.rows.map((row) => row.amount)))
</script>

<template>
  <ul class="bars">
    <li v-for="row in rows" :key="row.categoryId">
      <IconTile :icon="lookOfCategory(row.categoryId).icon" :color="lookOfCategory(row.categoryId).color" :size="40" />
      <div class="main">
        <div class="texts">
          <RouterLink v-if="link" :to="link(row.categoryId)" class="name">{{ nameOfCategory(row.categoryId) }}</RouterLink>
          <span v-else class="name">{{ nameOfCategory(row.categoryId) }}</span>
          <strong class="money">{{ formatMoney(row.amount, currency) }}</strong>
        </div>
        <div class="line">
          <div class="space"><div class="bar" :style="{ width: `${percentOf(row.amount, rows[0]!.amount)}%` }" /></div>
          <span class="small muted percent">{{ percentOf(row.amount, total) || 'under 1' }}%</span>
        </div>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.bars {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 14px;
}

li {
  display: flex;
  align-items: center;
  gap: 14px;
}

.main {
  flex: 1;
  min-width: 0;
}

.texts {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  line-height: 1.35;
}

.name {
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

a.name {
  color: rgb(var(--v-theme-primary));
}

.line {
  display: flex;
  align-items: center;
  gap: 10px;
}

.space {
  flex: 1;
}

.percent {
  min-width: 36px;
  text-align: right;
  white-space: nowrap;
}

.bar {
  height: 8px;
  min-width: 4px;
  border-radius: 2px 4px 4px 2px;
  background: rgb(var(--v-theme-chart));
}
</style>
