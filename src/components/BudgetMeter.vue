<script setup lang="ts">
import { mdiAlert, mdiAlertCircle } from '@mdi/js'
import { computed } from 'vue'
import type { BudgetStatus } from '@/composables/useBudgets'
import { formatMoney } from '@/domain/money'
import { percentOf } from '@/domain/spending'
import { budgetText } from '@/labels'

const props = defineProps<{ budget: Pick<BudgetStatus, 'name' | 'spent' | 'amount' | 'currency' | 'state'>; onHero?: boolean }>()
const percent = computed(() => percentOf(props.budget.spent, props.budget.amount))
/** The icon and the words say the same as the colour. */
const look = computed(() =>
  ({
    ok: { color: props.onHero ? '#FFFFFF' : 'chart', icon: undefined },
    near: { color: props.onHero ? '#FFB31F' : 'warning', icon: mdiAlert },
    over: { color: props.onHero ? '#FF9F88' : 'error', icon: mdiAlertCircle },
  })[props.budget.state],
)
</script>

<template>
  <div>
    <div class="numbers small">
      <span class="muted">{{ formatMoney(budget.spent, budget.currency) }} of {{ formatMoney(budget.amount, budget.currency) }}</span>
      <strong :class="budget.state === 'ok' || onHero ? '' : `text-${look.color}`">
        <v-icon v-if="look.icon" :icon="look.icon" :color="look.color" size="16" class="mr-1" />{{ budgetText(budget.spent, budget.amount, budget.currency) }}
      </strong>
    </div>
    <v-progress-linear
      :model-value="Math.min(percent, 100)" :color="look.color" :bg-opacity="onHero ? 0.22 : 0.14" height="10" rounded-bar
      :aria-label="`${budget.name}: ${percent}% of the budget used`" />
  </div>
</template>

<style scoped>
.numbers {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 16px;
  margin-bottom: 6px;
  font-variant-numeric: tabular-nums;
}
</style>
