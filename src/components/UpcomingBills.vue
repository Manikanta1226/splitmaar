<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCategories } from '@/composables/useCategories'
import { useOutlook } from '@/composables/useOutlook'
import { formatDay } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'

// The bills of the next 30 days, from the user's own list and from their groups. Shows nothing when there are none.
const { bills } = useOutlook()
const { lookOfCategory } = useCategories()
const SHORT = 3
const isLong = ref(false)
const shown = computed(() => (isLong.value ? bills.value : bills.value.slice(0, SHORT)))
</script>

<template>
  <section v-if="bills.length > 0" aria-labelledby="coming-up">
    <div class="section-title mt-0">
      <h2 id="coming-up">Coming up</h2>
      <button v-if="bills.length > SHORT" type="button" class="link" :aria-expanded="isLong" @click="isLong = !isLong">{{ isLong ? 'Show less' : `Show all ${bills.length}` }}</button>
    </div>
    <ul class="card rows">
      <li v-for="bill in shown" :key="bill.id">
        <ListRow :title="bill.title" :to="bill.to">
          <template #start><IconTile :icon="lookOfCategory(bill.categoryId).icon" :color="lookOfCategory(bill.categoryId).color" /></template>
          {{ formatDay(bill.on) }}{{ bill.groupName ? ` · Your share in ${bill.groupName}` : '' }}
          <template #end><strong class="money">{{ formatMoney(bill.amount, bill.currency) }}</strong></template>
        </ListRow>
      </li>
    </ul>
  </section>
</template>
