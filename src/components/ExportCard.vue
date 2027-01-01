<script setup lang="ts">
import { mdiDownload } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { toMessage } from '@/api/errors'
import { fetchExport } from '@/api/spending'
import { toCsv } from '@/domain/csv'
import { lastDayOf } from '@/domain/dates'
import { toMoneyInput } from '@/domain/money'
import { paymentMethodTitle } from '@/labels'
import { saveFile } from '@/platform/saveFile'

// Starts with the month that is on the screen.
const props = defineProps<{ month: string }>()
const from = ref('')
const to = ref('')
watch(() => props.month, (month) => { from.value = month; to.value = lastDayOf(month) }, { immediate: true })

const isValid = computed(() => Boolean(from.value && to.value && from.value <= to.value))
const isEmpty = ref(false)

const HEADER = ['Date', 'Note', 'Category', 'Group', 'Paid with', 'Currency', 'Total', 'Your share']
const amount = (value: number) => toMoneyInput(BigInt(value))

const download = useMutation({
  mutationFn: async () => {
    const rows = await fetchExport(from.value, to.value)
    isEmpty.value = rows.length === 0
    if (isEmpty.value) return
    const lines = rows.map((row) => [
      row.spent_on, row.description, row.category, row.in_group ? (row.group_name ?? 'A group you left') : '',
      paymentMethodTitle(row.payment_method), row.currency, row.total === null ? '' : amount(row.total), amount(row.my_share),
    ])
    await saveFile(`splitmaar-${from.value}-to-${to.value}.csv`, new Blob([toCsv([HEADER, ...lines])], { type: 'text/csv' }))
  },
})
</script>

<template>
  <section class="card pad">
    <h2>Download your expenses</h2>
    <p class="muted mb-4">A CSV file for Excel or Google Sheets, with your personal expenses and your share of each group expense.</p>
    <div class="fields dates mb-4">
      <v-text-field v-model="from" type="date" label="From" hide-details class="half-field" />
      <v-text-field v-model="to" type="date" label="To" hide-details class="half-field" />
    </div>
    <v-alert v-if="download.error.value" type="error" class="mb-4" :text="toMessage(download.error.value)" />
    <v-alert v-else-if="isEmpty" type="info" class="mb-4" text="There is nothing to download between these dates." />
    <v-btn color="primary" variant="tonal" size="large" :prepend-icon="mdiDownload" :disabled="!isValid" :loading="download.isPending.value" @click="download.mutate()">
      Download CSV
    </v-btn>
  </section>
</template>

<style scoped>
.dates {
  row-gap: 12px;
}
</style>
