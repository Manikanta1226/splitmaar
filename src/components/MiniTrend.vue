<script setup lang="ts">
import { computed } from 'vue'
import { formatShortMonth } from '@/domain/dates'
import { percentOf } from '@/domain/spending'

// Six small columns for a first impression. The Insights screen has the numbers, so screen readers skip this.
const props = defineProps<{ points: { month: string; amount: bigint }[] }>()
const highest = computed(() => props.points.reduce((most, { amount }) => (amount > most ? amount : most), 0n))
</script>

<template>
  <div class="trend" aria-hidden="true">
    <div v-for="(point, index) in points" :key="point.month" class="month" :class="{ now: index === points.length - 1 }">
      <div class="space"><div class="column" :style="{ height: `${Math.max(percentOf(point.amount, highest), 4)}%` }" /></div>
      {{ formatShortMonth(point.month) }}
    </div>
  </div>
</template>

<style scoped>
.trend {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  max-width: 420px;
}

.month {
  text-align: center;
  font-size: 0.75rem;
  color: rgb(var(--v-theme-hero-muted));
}

.now {
  color: #fff;
  font-weight: 700;
}

.space {
  display: flex;
  align-items: flex-end;
  height: 52px;
  margin-bottom: 4px;
}

.column {
  width: 100%;
  border-radius: 6px 6px 3px 3px;
  background: rgba(255, 255, 255, 0.24);
}

.now .column {
  background: rgb(var(--v-theme-accent));
}
</style>
