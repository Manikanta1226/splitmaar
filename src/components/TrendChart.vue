<script setup lang="ts">
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js'
import { onBeforeUnmount, useTemplateRef, watchEffect } from 'vue'
import { useTheme } from 'vuetify'
import { formatMoney } from '@/domain/money'

export interface TrendPoint {
  key: string
  /** Under the column. */
  label: string
  /** The full name, for the tooltip and the table. */
  title: string
  amount: bigint
}
const props = defineProps<{ points: TrendPoint[]; currency: string; unit: 'Day' | 'Month' }>()

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip)

const theme = useTheme()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let chart: Chart | undefined

// Drawn again when the numbers or the theme change.
watchEffect(
  () => {
    const { points, currency } = props
    const { colors, variables } = theme.current.value
    chart?.destroy()
    chart = undefined
    if (!canvas.value) return

    const { color, fontFamily } = getComputedStyle(canvas.value)
    const font = { family: fontFamily, size: 12 }
    const compact = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 })
    chart = new Chart(canvas.value, {
      type: 'bar',
      data: {
        labels: points.map((point) => point.label),
        // Only the height of a column. The amounts that are shown come from the exact values.
        datasets: [{ data: points.map((point) => Number(point.amount) / 100), backgroundColor: colors.chart, maxBarThickness: 24, borderRadius: 4, categoryPercentage: 0.9, barPercentage: 0.9 }],
      },
      options: {
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { color: `rgba(128, 128, 128, ${variables['border-opacity']})` }, ticks: { color, font, maxRotation: 0, autoSkipPadding: 12 } },
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: 'rgba(128, 128, 128, 0.25)' },
            ticks: { color, font, maxTicksLimit: 5, callback: (value) => compact.format(Number(value)) },
          },
        },
        plugins: {
          tooltip: {
            displayColors: false,
            callbacks: {
              title: ([item]) => points[item!.dataIndex]!.title,
              label: (item) => formatMoney(points[item.dataIndex]!.amount, currency),
            },
          },
        },
      },
    })
  },
  { flush: 'post' },
)
onBeforeUnmount(() => chart?.destroy())
</script>

<template>
  <div class="chart"><canvas ref="canvas" role="img" :aria-label="`Spending for each ${unit.toLowerCase()}. The table below has the numbers.`" /></div>
  <details class="mt-2">
    <summary class="link">Show as a table</summary>
    <v-table density="compact">
      <thead><tr><th scope="col">{{ unit }}</th><th scope="col" class="text-right">Spent</th></tr></thead>
      <tbody>
        <tr v-for="point in points" :key="point.key">
          <th scope="row" class="when">{{ point.title }}</th>
          <td class="text-right money">{{ formatMoney(point.amount, currency) }}</td>
        </tr>
      </tbody>
    </v-table>
  </details>
</template>

<style scoped>
.chart {
  position: relative;
  height: 220px;
}

summary {
  cursor: pointer;
}

.when {
  font-weight: 400;
}
</style>
