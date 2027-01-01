<script setup lang="ts">
import { mdiAccountGroup, mdiChevronRight, mdiPiggyBank, mdiReceiptText } from '@mdi/js'
import { computed } from 'vue'
import BudgetMeter from '@/components/BudgetMeter.vue'
import BudgetWarnings from '@/components/BudgetWarnings.vue'
import GroupRow from '@/components/GroupRow.vue'
import GroupTotals from '@/components/GroupTotals.vue'
import HeroAmount from '@/components/HeroAmount.vue'
import HeroCard from '@/components/HeroCard.vue'
import IconTile from '@/components/IconTile.vue'
import ListRow from '@/components/ListRow.vue'
import LoadError from '@/components/LoadError.vue'
import MainHeader from '@/components/MainHeader.vue'
import MiniTrend from '@/components/MiniTrend.vue'
import NotificationRow from '@/components/NotificationRow.vue'
import PageLoading from '@/components/PageLoading.vue'
import UpcomingBills from '@/components/UpcomingBills.vue'
import { useBudgets } from '@/composables/useBudgets'
import { useGroups } from '@/composables/useGroups'
import { useNotifications } from '@/composables/useNotifications'
import { useProfile } from '@/composables/useProfile'
import { useOutlook } from '@/composables/useOutlook'
import { trendOf, useSpending } from '@/composables/useSpending'
import { formatMonth, formatShortDate } from '@/domain/dates'
import { formatMoney, formatWhole } from '@/domain/money'
import { roughly } from '@/domain/outlook'
import { currenciesOf, spentIn } from '@/domain/spending'

const { month, budgets, error, retry } = useBudgets()
const { data: spending } = useSpending(() => month)
const { profileQuery, profile } = useProfile()
const { groupsQuery, groups, openGroups } = useGroups()
const { notifications } = useNotifications()

/** What was spent this month: the user's own currency large, any others below it. */
const totals = computed(() => {
  const rows = (spending.value ?? []).filter((row) => row.month === month)
  return currenciesOf(rows, profile.value?.default_currency ?? 'INR').map((currency) => ({ currency, amount: spentIn(rows, month, currency) }))
})
const trend = computed(() => trendOf(spending.value ?? [], month, totals.value[0]!.currency))
const hasPast = computed(() => trend.value.slice(0, -1).some(({ amount }) => amount > 0n))

const { today, lastDay, forecastFor, safeIn, billsLeft } = useOutlook()
const forecast = computed(() => forecastFor(totals.value[0]!.currency))
const overall = computed(() => budgets.value?.find((budget) => budget.categoryId === null))
const safe = computed(() => (overall.value ? safeIn(overall.value) : 0n))
const isNew = computed(() => groups.value?.length === 0 && spending.value?.length === 0)
const news = computed(() => notifications.value?.slice(0, 3) ?? [])

const isReady = computed(() => budgets.value && profile.value && groups.value)
const loadError = computed(() => error.value ?? [profileQuery, groupsQuery].find((query) => query.isError.value && !query.data.value)?.error.value)
function retryAll() {
  retry()
  void profileQuery.refetch()
  void groupsQuery.refetch()
}

const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
</script>

<template>
  <div class="page">
    <MainHeader :title="profile ? `Hi, ${profile.display_name.split(' ')[0]}` : 'Home'" :subtitle="weekday" />
    <div v-if="isReady" class="columns">
      <div class="stack">
        <HeroCard>
          <div class="d-flex align-center justify-space-between">
            <h2 class="muted">Spent in {{ formatMonth(month) }}</h2>
            <RouterLink to="/insights" class="hero-link">Insights<v-icon :icon="mdiChevronRight" size="20" /></RouterLink>
          </div>
          <HeroAmount :text="formatMoney(totals[0]!.amount, totals[0]!.currency)" />
          <div v-if="totals.length > 1" class="others">
            <span v-for="total in totals.slice(1)" :key="total.currency" class="other money">+ {{ formatMoney(total.amount, total.currency) }}</span>
          </div>
          <p class="small muted mt-1">Your own expenses and your share in groups</p>
          <p v-if="forecast" class="small" data-testid="forecast">About <strong class="money">{{ formatWhole(roughly(forecast), totals[0]!.currency) }}</strong> likely by {{ formatShortDate(lastDay) }}</p>
          <MiniTrend v-if="hasPast" :points="trend" class="mt-5" />
          <div class="budget">
            <template v-if="overall">
              <BudgetMeter :budget="overall" on-hero />
              <p v-if="safe > 0n" class="small mt-2" data-testid="safe-per-day">
                You can spend <strong class="money">{{ formatWhole(safe, overall.currency) }}</strong> {{ today < lastDay ? `a day until ${formatShortDate(lastDay)}` : 'today' }}{{ billsLeft(overall.currency) > 0n ? ', and the bills are covered' : '' }}
              </p>
            </template>
            <RouterLink v-else to="/personal?tab=budgets" class="hero-link"><v-icon :icon="mdiPiggyBank" size="20" class="mr-2" />Set a budget for the month</RouterLink>
          </div>
        </HeroCard>
        <BudgetWarnings :budgets="budgets!.filter((budget) => budget !== overall)" />
        <UpcomingBills />
      </div>

      <div class="stack">
        <section v-if="isNew" class="card pad">
          <h2>Three ways to start</h2>
          <ul class="starts">
            <li>
              <ListRow title="Add your first expense" to="/personal/new"><template #start><IconTile :icon="mdiReceiptText" /></template>What you spent today, in a few seconds</ListRow>
            </li>
            <li>
              <ListRow title="Split with friends" to="/groups"><template #start><IconTile :icon="mdiAccountGroup" color="#0E7490" /></template>Make a group for a trip or your home</ListRow>
            </li>
            <li>
              <ListRow title="Set a budget" to="/personal?tab=budgets"><template #start><IconTile :icon="mdiPiggyBank" color="#B45309" /></template>Get a warning before you pass it</ListRow>
            </li>
          </ul>
        </section>
        <template v-else>
          <GroupTotals v-if="groups!.length > 0" :groups="groups!" />
          <section>
            <div class="section-title mt-0">
              <h2>Your groups</h2>
              <RouterLink to="/groups" class="link">{{ openGroups.length > 0 ? 'See all' : 'Make one' }}</RouterLink>
            </div>
            <ul v-if="openGroups.length > 0" class="card rows">
              <li v-for="group in openGroups.slice(0, 4)" :key="group.id"><GroupRow :group="group" /></li>
            </ul>
            <p v-else class="card pad muted">Split a trip, the rent or a dinner with friends. The app works out who owes whom.</p>
          </section>
        </template>
        <section v-if="news.length > 0" aria-labelledby="news">
          <div class="section-title mt-0">
            <h2 id="news">What friends did</h2>
            <RouterLink to="/notifications" class="link">See all</RouterLink>
          </div>
          <ul class="card rows">
            <li v-for="item in news" :key="item.id"><NotificationRow :item="item" /></li>
          </ul>
        </section>
      </div>
    </div>
    <LoadError v-else-if="loadError" title="Home did not load" :error="loadError" @retry="retryAll" />
    <PageLoading v-else hero :rows="3" />
  </div>
</template>

<style scoped>
h2.muted {
  font-size: 1rem;
}

.hero-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: #fff;
  font-weight: 650;
  text-decoration: none;
}

.hero-link:hover {
  text-decoration: underline;
}

.others {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.other {
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  font-weight: 650;
}

.budget {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
}

.starts {
  list-style: none;
  padding: 0;
  margin: 8px -12px -8px;
}
</style>
