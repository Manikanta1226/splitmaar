<script setup lang="ts">
import { mdiDelete, mdiPencil, mdiPiggyBank, mdiPlus } from '@mdi/js'
import { ref } from 'vue'
import { deleteBudget } from '@/api/personal'
import { useBudgets, type BudgetStatus } from '@/composables/useBudgets'
import { formatMonth } from '@/domain/dates'
import { useCategories } from '@/composables/useCategories'
import { reload } from '@/queryClient'
import BudgetDialog from './BudgetDialog.vue'
import BudgetMeter from './BudgetMeter.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import EmptyState from './EmptyState.vue'
import IconTile from './IconTile.vue'
import LoadError from './LoadError.vue'
import PageLoading from './PageLoading.vue'

const { month, budgets, error, retry } = useBudgets()
const { lookOfCategory } = useCategories()
const refresh = () => reload(['personal', 'budgets'])

const chosen = ref<BudgetStatus>()
const formOpen = ref(false)
function openForm(budget?: BudgetStatus) {
  chosen.value = budget
  formOpen.value = true
}

const removeOpen = ref(false)
async function remove() {
  await deleteBudget(chosen.value!.id)
  await refresh()
}
</script>

<template>
  <LoadError v-if="error" title="The budgets did not load" :error="error" @retry="retry" />
  <PageLoading v-else-if="!budgets" />
  <template v-else>
    <EmptyState
      v-if="budgets.length === 0" class="card" :icon="mdiPiggyBank" title="No budgets yet"
      text="Set a limit for a month, for everything or for one category. You see a warning at 80% and at 100%." action-text="Set a budget" @action="openForm()" />
    <template v-else>
      <div class="section-title mt-0 mb-2">
        <p class="small muted">{{ formatMonth(month) }}. Counts your personal expenses and your own share in groups.</p>
        <v-btn color="primary" variant="flat" :prepend-icon="mdiPlus" @click="openForm()">Set a budget</v-btn>
      </div>
      <ul class="budgets">
        <li v-for="budget in budgets" :key="budget.id" class="card pad">
          <div class="d-flex align-center ga-3 mb-3">
            <IconTile
              :icon="budget.categoryId ? lookOfCategory(budget.categoryId).icon : mdiPiggyBank" :color="budget.categoryId ? lookOfCategory(budget.categoryId).color : undefined"
              :size="40" />
            <h2 class="flex-grow-1 name">{{ budget.name }}</h2>
            <span class="d-flex mr-n2">
              <v-btn :icon="mdiPencil" variant="text" size="small" :aria-label="`Change budget: ${budget.name}`" @click="openForm(budget)" />
              <v-btn
                :icon="mdiDelete" variant="text" size="small" :aria-label="`Remove budget: ${budget.name}`"
                @click="((chosen = budget), (removeOpen = true))" />
            </span>
          </div>
          <BudgetMeter :budget="budget" />
        </li>
      </ul>
    </template>

    <BudgetDialog v-model="formOpen" :budget="chosen" :taken="budgets.map((budget) => budget.categoryId)" @saved="refresh" />
    <ConfirmDialog
      v-model="removeOpen" :title="`Remove the budget for “${chosen?.name}”?`" text="Your expenses stay as they are." confirm-text="Remove" :action="remove" />
  </template>
</template>

<style scoped>
.budgets {
  list-style: none;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 12px;
}

.name {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
