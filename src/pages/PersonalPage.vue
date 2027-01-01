<script setup lang="ts">
import { mdiTagMultipleOutline } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BudgetList from '@/components/BudgetList.vue'
import BudgetWarnings from '@/components/BudgetWarnings.vue'
import CategoriesDialog from '@/components/CategoriesDialog.vue'
import MainHeader from '@/components/MainHeader.vue'
import PersonalExpenseList from '@/components/PersonalExpenseList.vue'
import RecurringList from '@/components/RecurringList.vue'
import { useBudgets } from '@/composables/useBudgets'

const route = useRoute()
const router = useRouter()
const { budgets } = useBudgets()

// Kept in the address, so going back returns to the same tab.
const tab = computed({
  get: () => (route.query.tab === 'budgets' || route.query.tab === 'recurring' ? route.query.tab : 'expenses'),
  set: (value) => void router.replace({ query: { ...route.query, tab: value === 'expenses' ? undefined : value } }),
})
const categoriesOpen = ref(false)
</script>

<template>
  <div class="page middle">
    <MainHeader title="Personal">
      <v-btn :icon="mdiTagMultipleOutline" variant="text" aria-label="Categories" title="Categories" @click="categoriesOpen = true" />
    </MainHeader>

    <v-tabs v-model="tab" class="segments mb-4" grow>
      <v-tab value="expenses">Expenses</v-tab>
      <v-tab value="budgets">Budgets</v-tab>
      <v-tab value="recurring">Recurring</v-tab>
    </v-tabs>
    <v-tabs-window v-model="tab">
      <v-tabs-window-item value="expenses">
        <BudgetWarnings v-if="budgets" :budgets="budgets" class="mb-4" />
        <PersonalExpenseList />
      </v-tabs-window-item>
      <v-tabs-window-item value="budgets"><BudgetList /></v-tabs-window-item>
      <v-tabs-window-item value="recurring"><RecurringList /></v-tabs-window-item>
    </v-tabs-window>
    <CategoriesDialog v-model="categoriesOpen" />
  </div>
</template>

<style scoped>
.middle {
  max-width: 800px;
}
</style>
