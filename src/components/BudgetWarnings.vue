<script setup lang="ts">
import { mdiAlert, mdiAlertCircle } from '@mdi/js'
import { computed } from 'vue'
import type { BudgetStatus } from '@/composables/useBudgets'
import { percentOf } from '@/domain/spending'
import { budgetText } from '@/labels'

// One line for each budget that is at 80% or more this month. Shows nothing when all is well.
const props = defineProps<{ budgets: BudgetStatus[] }>()
const watched = computed(() => props.budgets.filter((budget) => budget.state !== 'ok'))
</script>

<template>
  <RouterLink v-if="watched.length > 0" to="/personal?tab=budgets" class="card warnings press">
    <span v-for="budget in watched" :key="budget.id" class="line" :class="budget.state">
      <v-icon :icon="budget.state === 'over' ? mdiAlertCircle : mdiAlert" size="22" />
      <span class="text">
        <strong class="d-block">{{ budget.name }}</strong>
        <span class="small">{{ percentOf(budget.spent, budget.amount) }}% of the budget used, {{ budgetText(budget.spent, budget.amount, budget.currency) }}</span>
      </span>
    </span>
  </RouterLink>
</template>

<style scoped>
.warnings {
  display: grid;
  overflow: hidden;
  color: inherit;
  text-decoration: none;
}

.line {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 20px;
}

.line + .line {
  border-top: 1px solid var(--line);
}

.text {
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.near .v-icon {
  color: rgb(var(--v-theme-warning));
}

.over .v-icon {
  color: rgb(var(--v-theme-error));
}

.near {
  background: rgba(var(--v-theme-warning), 0.08);
}

.over {
  background: rgba(var(--v-theme-error), 0.08);
}
</style>
