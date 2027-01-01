<script setup lang="ts">
import { mdiAccountPlus, mdiHandCoin } from '@mdi/js'
import { computed } from 'vue'
import type { Group, Member } from '@/api/groups'
import { useBalances } from '@/composables/useBalances'
import type { Transfer } from '@/domain/balances'
import { formatMoney } from '@/domain/money'
import { GROUP_TYPES } from '@/labels'
import HeroAmount from './HeroAmount.vue'
import HeroCard from './HeroCard.vue'
import IconTile from './IconTile.vue'
import MemberAvatar from './MemberAvatar.vue'

// The top of a group: where the user stands, who is in it, and the two things people come for.
const props = defineProps<{ group: Group; me: Member; members: Member[] }>()
defineEmits<{ settle: [start?: Transfer]; invite: [] }>()

const { balances, payments } = useBalances(() => props.group)
const balance = computed(() => balances.value?.get(props.me.id))
/** Without simplifying, someone can owe one person exactly what another owes them. */
const isEvenButOwing = computed(
  () => balance.value === 0n && payments.value?.some((row) => row.fromMemberId === props.me.id || row.toMemberId === props.me.id),
)
/** The payment to start from: the most the user owes to one person, or else the most one person owes them. */
const mainPayment = computed(() => {
  const sorted = [...(payments.value ?? [])].sort((a, b) => (a.amount > b.amount ? -1 : 1))
  return sorted.find((row) => row.fromMemberId === props.me.id) ?? sorted.find((row) => row.toMemberId === props.me.id)
})
const peopleText = computed(() => `${props.members.length} ${props.members.length === 1 ? 'person' : 'people'}`)
</script>

<template>
  <HeroCard>
    <div class="d-flex align-start justify-space-between ga-4">
      <div data-testid="my-balance" class="balance">
        <template v-if="balance">
          <p class="muted strong">{{ balance > 0n ? 'You are owed' : 'You owe' }}</p>
          <HeroAmount :text="formatMoney(balance > 0n ? balance : -balance, group.currency)" />
        </template>
        <p v-else-if="balance === 0n" class="heading-1 even">{{ isEvenButOwing ? 'You owe as much as you are owed' : 'You are settled up' }}</p>
      </div>
      <IconTile :icon="GROUP_TYPES[group.type].icon" :color="GROUP_TYPES[group.type].color" />
    </div>
    <RouterLink :to="`/groups/${group.id}/settings`" class="people">
      <MemberAvatar v-for="member in members.slice(0, 5)" :key="member.id" :name="member.display_name" :avatar="member.profiles?.avatar" :size="32" class="face" />
      <span class="small strong ml-2">{{ peopleText }}</span>
    </RouterLink>
    <div v-if="!group.archived_at" class="actions">
      <v-btn v-if="members.length > 1" variant="flat" :prepend-icon="mdiHandCoin" @click="$emit('settle', mainPayment)">Settle up</v-btn>
      <v-btn :variant="members.length > 1 ? 'tonal' : 'flat'" :prepend-icon="mdiAccountPlus" @click="$emit('invite')">Invite people</v-btn>
    </div>
  </HeroCard>
</template>

<style scoped>
.balance {
  flex: 1;
  min-width: 0;
  min-height: 76px;
}

.even {
  max-width: 300px;
  padding-top: 8px;
}

.people {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin: 2px 0 8px;
  color: #fff;
  text-decoration: none;
}

.people:hover {
  text-decoration: underline;
}

.face {
  border: 2px solid rgb(var(--v-theme-hero));
  box-sizing: content-box;
}

.face + .face {
  margin-left: -10px;
}
</style>
