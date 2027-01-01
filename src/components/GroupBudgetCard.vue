<script setup lang="ts">
import { mdiPencil, mdiPiggyBank } from '@mdi/js'
import { ref } from 'vue'
import type { Group } from '@/api/groups'
import { useGroupStats } from '@/composables/useGroupStats'
import { formatShortDate, localDate } from '@/domain/dates'
import { formatWhole } from '@/domain/money'
import BudgetMeter from './BudgetMeter.vue'
import GroupBudgetDialog from './GroupBudgetDialog.vue'

// Shows nothing without a budget, unless it should offer to set one.
const props = defineProps<{ group: Group; offer?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { budget } = useGroupStats(() => props.group, () => props.group.budget !== null)
const open = ref(false)
</script>

<template>
  <section v-if="budget" class="card budget">
    <div class="d-flex align-center justify-space-between ga-2">
      <h2 class="heading-3">
        Group budget<span v-if="budget.perDay && budget.until" class="small muted per-day">
          <span class="money">{{ formatWhole(budget.perDay, group.currency) }}</span> {{ budget.until > localDate() ? `a day until ${formatShortDate(budget.until)}` : 'left for today' }}</span>
      </h2>
      <v-btn v-if="!group.archived_at" :icon="mdiPencil" variant="text" size="small" class="mr-n2" aria-label="Change the group budget" @click="open = true" />
    </div>
    <BudgetMeter :budget="budget" />
  </section>
  <v-btn
    v-else-if="offer && group.budget === null && !group.archived_at" variant="tonal" color="primary" size="large" block :prepend-icon="mdiPiggyBank"
    @click="open = true">
    Set a budget for the group
  </v-btn>
  <GroupBudgetDialog v-model="open" :group="group" @saved="emit('changed')" />
</template>

<style scoped>
.budget {
  padding: 10px 20px 18px;
}

.per-day {
  margin-left: 8px;
  font-weight: 400;
}
</style>
