<script setup lang="ts">
import { mdiCheckDecagram } from '@mdi/js'
import { computed } from 'vue'
import type { fetchGroups } from '@/api/groups'
import { totalsByCurrency } from '@/domain/balances'
import { formatMoney } from '@/domain/money'
import { percentOf } from '@/domain/spending'
import { balanceColor } from '@/labels'

// What the user owes and is owed in all groups, and one bar that is split in the same proportion.
const props = defineProps<{ groups: Awaited<ReturnType<typeof fetchGroups>> }>()

/** One line for each currency. Archived groups count too, because that money is still owed. */
const totals = computed(() =>
  totalsByCurrency(props.groups.map(({ currency, balance }) => ({ currency, amount: balance })))
    .filter(({ youOwe, youAreOwed }) => youOwe > 0n || youAreOwed > 0n)
    .map((total) => ({ ...total, owedPercent: percentOf(total.youAreOwed, total.youAreOwed + total.youOwe) })),
)
</script>

<template>
  <section class="card pad" aria-labelledby="totals-title">
    <div class="section-title mt-n2 mb-1">
      <h2 id="totals-title">With your friends</h2>
      <RouterLink to="/friends" class="link">Friend by friend</RouterLink>
    </div>
    <p v-if="totals.length === 0" class="d-flex align-center ga-2">
      <v-icon :icon="mdiCheckDecagram" color="success" /> You are settled up in every group.
    </p>
    <div v-for="total in totals" :key="total.currency" class="total">
      <div class="sides">
        <div>
          <div class="small muted">You are owed</div>
          <div class="money-large" :class="balanceColor(total.youAreOwed)">{{ formatMoney(total.youAreOwed, total.currency) }}</div>
        </div>
        <div class="text-right">
          <div class="small muted">You owe</div>
          <div class="money-large" :class="balanceColor(-total.youOwe)">{{ formatMoney(total.youOwe, total.currency) }}</div>
        </div>
      </div>
      <div class="bar" aria-hidden="true">
        <span v-if="total.youAreOwed > 0n" class="owed" :style="{ flexGrow: Math.max(total.owedPercent, 3) }" />
        <span v-if="total.youOwe > 0n" class="owe" :style="{ flexGrow: Math.max(100 - total.owedPercent, 3) }" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.total + .total {
  margin-top: 20px;
}

.sides {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
}

.bar {
  display: flex;
  gap: 3px;
  height: 10px;
  margin-top: 10px;
}

.bar span {
  flex-basis: 0;
  border-radius: 3px;
}

.bar span:first-child {
  border-top-left-radius: 999px;
  border-bottom-left-radius: 999px;
}

.bar span:last-child {
  border-top-right-radius: 999px;
  border-bottom-right-radius: 999px;
}

.owed {
  background: rgb(var(--v-theme-success));
}

.owe {
  background: rgb(var(--v-theme-error));
}
</style>
