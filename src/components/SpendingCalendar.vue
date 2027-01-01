<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useCategories } from '@/composables/useCategories'
import { formatDate, formatDay } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { daysOfMonth, heatLevels, type DaySpending } from '@/domain/outlook'

// A month as a calendar: the more was spent on a day, the stronger its colour. The days are real
// radio buttons, so arrow keys go from day to day, and each one says its amount.
const props = defineProps<{ rows: DaySpending[]; month: string; currency: string; today: string }>()
const { nameOfCategory } = useCategories()
const name = useId()

const days = computed(() => daysOfMonth(props.rows, props.month, props.currency))
const levels = computed(() => heatLevels(days.value))
const highest = computed(() => days.value.reduce((most, day) => (day.amount > most.amount ? day : most)))

/** The most expensive day, until another one is chosen. */
const picked = ref<string>()
watch(() => [props.month, props.currency], () => (picked.value = undefined))
const chosen = computed({ get: () => picked.value ?? highest.value.date, set: (date) => (picked.value = date) })
const day = computed(() => days.value.find(({ date }) => date === chosen.value) ?? highest.value)
const parts = computed(() =>
  props.rows.filter((row) => row.date === day.value.date && row.currency === props.currency).sort((a, b) => (a.amount > b.amount ? -1 : 1)))

// Sunday first, like calendars in India and the date fields of the browser.
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const firstColumn = computed(() => {
  const [year, month] = props.month.split('-').map(Number) as [number, number]
  return new Date(year, month - 1, 1).getDay() + 1
})
</script>

<template>
  <div>
    <div class="grid small muted" aria-hidden="true"><span v-for="weekday in WEEKDAYS" :key="weekday" class="weekday">{{ weekday }}</span></div>
    <div class="grid" role="radiogroup" aria-label="Spending on each day">
      <label
        v-for="(each, index) in days" :key="each.date" class="day focus-ring" :class="[`level-${levels[index]}`, { chosen: each.date === chosen, future: each.date > today }]"
        :style="index === 0 ? { gridColumnStart: firstColumn } : undefined">
        <input v-model="chosen" type="radio" :name="name" :value="each.date" />
        <span class="d-sr-only">{{ formatDate(each.date) }}, {{ formatMoney(each.amount, currency) }}</span>
        <span aria-hidden="true">{{ index + 1 }}</span>
      </label>
    </div>
    <p class="legend small muted" aria-hidden="true">Less <span v-for="level in 5" :key="level" class="swatch" :class="`level-${level - 1}`" /> More</p>
    <div class="chosen-day">
      <div class="d-flex justify-space-between ga-4">
        <span>{{ formatDay(day.date, today) }}<span v-if="day.date === highest.date" class="muted">, the most expensive day</span></span>
        <strong class="money">{{ formatMoney(day.amount, currency) }}</strong>
      </div>
      <div v-for="part in parts" :key="part.categoryId" class="small muted d-flex justify-space-between ga-4">
        <span>{{ nameOfCategory(part.categoryId) }}</span><span class="money">{{ formatMoney(part.amount, currency) }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}

.weekday {
  padding-bottom: 4px;
  text-align: center;
}

.day {
  position: relative;
  display: grid;
  place-items: center;
  height: 44px;
  border-radius: 10px;
  font-size: 0.9375rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.day > input {
  position: absolute;
  z-index: 1;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

/* One hue, from the card itself to the full colour. */
.level-0 {
  box-shadow: inset 0 0 0 1px var(--line);
}

.level-1 {
  background: color-mix(in srgb, rgb(var(--v-theme-chart)) 16%, rgb(var(--v-theme-surface)));
}

.level-2 {
  background: color-mix(in srgb, rgb(var(--v-theme-chart)) 34%, rgb(var(--v-theme-surface)));
}

.level-3 {
  background: color-mix(in srgb, rgb(var(--v-theme-chart)) 58%, rgb(var(--v-theme-surface)));
}

.level-4 {
  background: rgb(var(--v-theme-chart));
  color: rgb(var(--v-theme-surface));
}

.future.level-0 {
  color: rgb(var(--v-theme-muted));
}

.day.chosen {
  outline: 2.5px solid rgb(var(--v-theme-on-surface));
  outline-offset: 1px;
}

.day.focus-ring:has(:focus-visible) {
  outline: 3px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 10px;
}

.swatch {
  width: 14px;
  height: 14px;
  border-radius: 4px;
}

.chosen-day {
  margin-top: 10px;
  padding: 12px 16px;
  border-radius: 16px;
  background: rgb(var(--v-theme-soft));
}
</style>
