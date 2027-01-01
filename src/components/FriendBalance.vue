<script setup lang="ts">
import type { Friend } from '@/domain/friends'
import { isOpen } from '@/domain/friends'
import { formatMoney } from '@/domain/money'

// What is open with one friend, a line for each currency.
defineProps<{ friend: Friend }>()
</script>

<template>
  <span v-if="friend.totals.length === 0" class="small muted">{{ isOpen(friend) ? 'Cancels out' : 'Settled up' }}</span>
  <span v-for="total in friend.totals" v-else :key="total.currency" class="d-block">
    <span class="small muted d-block">{{ total.amount > 0n ? 'Owes you' : 'You owe' }}</span>
    <strong class="money" :class="total.amount > 0n ? 'text-success' : 'text-error'">{{ formatMoney(total.amount > 0n ? total.amount : -total.amount, total.currency) }}</strong>
  </span>
</template>
