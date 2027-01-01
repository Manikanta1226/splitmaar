<script setup lang="ts">
import { mdiAccountOff, mdiChartBar, mdiDownload, mdiImage } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { computed } from 'vue'
import { toMessage } from '@/api/errors'
import { fetchGroupExport } from '@/api/expenses'
import { fetchAllSettlements } from '@/api/settlements'
import CategoryBars from '@/components/CategoryBars.vue'
import EmptyState from '@/components/EmptyState.vue'
import GroupBudgetCard from '@/components/GroupBudgetCard.vue'
import HeroAmount from '@/components/HeroAmount.vue'
import HeroCard from '@/components/HeroCard.vue'
import ListRow from '@/components/ListRow.vue'
import LoadError from '@/components/LoadError.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import TrendChart, { type TrendPoint } from '@/components/TrendChart.vue'
import { useCategories } from '@/composables/useCategories'
import { useGroup } from '@/composables/useGroup'
import { useGroupStats } from '@/composables/useGroupStats'
import { isOffline } from '@/connection'
import { toCsv } from '@/domain/csv'
import { addDays, addMonths, formatDate, formatMonth, formatShortDate, formatShortMonth, monthOf } from '@/domain/dates'
import { groupRows } from '@/domain/groupExport'
import { formatMoney } from '@/domain/money'
import { percentOf } from '@/domain/spending'
import { saveFile } from '@/platform/saveFile'
import { sharePicture } from '@/platform/share'
import { drawTripCard } from '@/platform/tripCard'
import { useUiStore } from '@/stores/ui'

// What a group spent: in total, on what, when and who.
const props = defineProps<{ groupId: string }>()
const ui = useUiStore()
const { groupQuery, group, members, me, nameOf, refreshGroup } = useGroup(() => props.groupId)
const { statsQuery, stats } = useGroupStats(() => group.value)
const { categoriesQuery, nameOfCategory } = useCategories()

const failed = computed(() => [groupQuery, statsQuery, categoriesQuery].find((query) => query.isError.value && !query.data.value))
const money = (amount: bigint) => formatMoney(amount, group.value!.currency)
const memberOf = (id: string) => members.value.find((member) => member.id === id)

const dates = computed(() => {
  const { from, to } = stats.value ?? {}
  if (!from || !to) return ''
  return from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`
})
const countText = computed(() => `${stats.value!.count} ${stats.value!.count === 1 ? 'expense' : 'expenses'}`)
const sharing = computed(() => stats.value!.members.filter((row) => row.share > 0n))
const average = computed(() => (sharing.value.length > 1 ? stats.value!.total / BigInt(sharing.value.length) : undefined))
const myShare = computed(() => stats.value!.members.find((row) => row.memberId === me.value!.id)?.share ?? 0n)
const mostShared = computed(() => stats.value!.members.reduce((most, { share }) => (share > most ? share : most), 0n))

/** Every day or month between the first and the last expense, also those without one. */
const points = computed<TrendPoint[]>(() => {
  const { from, to, unit, periods } = stats.value!
  if (!from || !to) return []
  const amounts = new Map(periods.map((row) => [row.start, row.amount]))
  const isDay = unit === 'day'
  const list: TrendPoint[] = []
  for (let key = isDay ? from : monthOf(from); key <= to; key = isDay ? addDays(key, 1) : addMonths(key, 1)) {
    list.push({ key, label: isDay ? formatShortDate(key) : formatShortMonth(key), title: isDay ? formatDate(key) : formatMonth(key), amount: amounts.get(key) ?? 0n })
  }
  return list
})

const fileName = computed(() => group.value!.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'group')
const onError = (cause: unknown) => ui.showToast(toMessage(cause))

const card = useMutation({
  mutationFn: async () => {
    const { total, categories, members: rows } = stats.value!
    const picture = await drawTripCard({
      title: group.value!.name,
      dates: dates.value,
      total: money(total),
      facts: [countText.value, `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`, average.value !== undefined ? `${money(average.value)} each` : ''].filter(Boolean),
      categories: categories.slice(0, 4).map((row) => ({ name: nameOfCategory(row.categoryId), amount: money(row.amount), percent: percentOf(row.amount, total) })),
    })
    return sharePicture(`${fileName.value}.png`, group.value!.name, picture)
  },
  onSuccess: (result) => { if (result === 'saved') ui.showToast('The picture is in your downloads') },
  onError,
})

const download = useMutation({
  mutationFn: async () => {
    const [expenses, payments] = await Promise.all([fetchGroupExport(props.groupId), fetchAllSettlements(props.groupId)])
    const rows = groupRows({
      currency: group.value!.currency,
      members: members.value.map((member) => ({ id: member.id, name: member.display_name })),
      expenses: expenses.map((row) => ({ ...row, category: nameOfCategory(row.categoryId) })),
      payments,
    })
    await saveFile(`${fileName.value}.csv`, new Blob([toCsv(rows)], { type: 'text/csv' }))
  },
  onError,
})
</script>

<template>
  <div class="page">
    <PageHeader title="Statistics" :parent="`/groups/${groupId}`" />
    <EmptyState
      v-if="group === null" :icon="mdiAccountOff" title="Group not found" text="It was deleted, or you are not a member of it." action-text="Go to my groups"
      to="/groups" />
    <template v-else-if="group && me && stats && categoriesQuery.data.value">
      <template v-if="stats.count === 0">
        <EmptyState class="card mb-4" :icon="mdiChartBar" title="Nothing to count yet" text="Add the first expense, and this page shows what you spend together." />
        <GroupBudgetCard :group="group" offer @changed="refreshGroup" />
      </template>
      <div v-else class="columns">
        <div class="stack">
          <HeroCard>
            <h2 class="muted">{{ group.name }} spent</h2>
            <HeroAmount :text="money(stats.total)" />
            <p class="small muted mt-1">{{ countText }} · {{ dates }}</p>
            <dl class="facts">
              <div><dt class="small muted">Your share</dt><dd class="money strong">{{ money(myShare) }}</dd></div>
              <div v-if="average !== undefined"><dt class="small muted">For each person</dt><dd class="money strong">{{ money(average) }}</dd></div>
            </dl>
          </HeroCard>
          <GroupBudgetCard :group="group" offer @changed="refreshGroup" />
          <section class="card pad">
            <h2 class="mb-4">By category</h2>
            <CategoryBars :rows="stats.categories" :currency="group.currency" :link="(id) => `/groups/${groupId}?category=${id}`" />
          </section>
        </div>

        <div class="stack">
          <section class="card pad">
            <h2 class="mb-4">{{ stats.unit === 'day' ? 'Day by day' : 'Month by month' }}</h2>
            <TrendChart :points="points" :currency="group.currency" :unit="stats.unit === 'day' ? 'Day' : 'Month'" />
          </section>
          <section class="card pad">
            <h2>Person by person</h2>
            <p class="small muted mb-3">The bar is each person's share, whoever paid.</p>
            <ul class="people">
              <li v-for="row in stats.members" :key="row.memberId">
                <MemberAvatar :name="memberOf(row.memberId)?.display_name ?? '?'" :avatar="memberOf(row.memberId)?.profiles?.avatar" :size="40" />
                <div class="main">
                  <div class="texts"><span class="name">{{ nameOf(row.memberId) }}</span><strong class="money">{{ money(row.share) }}</strong></div>
                  <div class="bar" :style="{ width: `${percentOf(row.share, mostShared)}%` }" />
                  <span class="small muted">Paid {{ money(row.paid) }}</span>
                </div>
              </li>
            </ul>
          </section>
          <section v-if="stats.biggest">
            <h2 class="section-title mt-0">The biggest one</h2>
            <div class="card rows">
              <ListRow :title="stats.biggest.description" :to="`/groups/${groupId}/expenses/${stats.biggest.id}`">
                {{ formatDate(stats.biggest.spent_on) }}
                <template #end><strong class="money">{{ money(stats.biggest.amount) }}</strong></template>
              </ListRow>
            </div>
          </section>
          <section class="card pad">
            <h2>Keep it or show it</h2>
            <p class="muted mb-4">A picture for the group chat, which says nothing about who owes what, or all expenses and payments as a file for Excel and Google Sheets.</p>
            <div class="actions">
              <v-btn color="primary" variant="flat" :prepend-icon="mdiImage" :loading="card.isPending.value" @click="card.mutate()">Share a picture</v-btn>
              <v-btn color="primary" variant="tonal" :prepend-icon="mdiDownload" :disabled="isOffline" :loading="download.isPending.value" @click="download.mutate()">Download CSV</v-btn>
            </div>
          </section>
        </div>
      </div>
    </template>
    <LoadError v-else-if="failed" title="The statistics did not load" :error="failed.error.value" @retry="failed.refetch()" />
    <PageLoading v-else hero />
  </div>
</template>

<style scoped>
h2.muted {
  font-size: 1rem;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  margin: 18px 0 0;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
}

.facts dd {
  margin: 0;
  font-size: 1.125rem;
}

.people {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 16px;
}

.people li {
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

.bar {
  height: 8px;
  min-width: 4px;
  margin: 6px 0 4px;
  border-radius: 2px 4px 4px 2px;
  background: rgb(var(--v-theme-chart));
}
</style>
