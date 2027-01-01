<script setup lang="ts">
import { mdiAccountOff, mdiHandCoin, mdiHandWave } from '@mdi/js'
import { computed, ref } from 'vue'
import type { GroupType } from '@/api/groups'
import AppDialog from '@/components/AppDialog.vue'
import AskDialog from '@/components/AskDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import HeroAmount from '@/components/HeroAmount.vue'
import HeroCard from '@/components/HeroCard.vue'
import IconTile from '@/components/IconTile.vue'
import ListRow from '@/components/ListRow.vue'
import LoadError from '@/components/LoadError.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import SettleFriendForm from '@/components/SettleFriendForm.vue'
import { useFriends } from '@/composables/useFriends'
import { openGroupsIn, type SharedGroup } from '@/domain/friends'
import { formatMoney } from '@/domain/money'
import { balanceColor, GROUP_TYPES } from '@/labels'
import { readPendingPayments } from '@/platform/upi'
import { reload } from '@/queryClient'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ friendKey: string }>()
const ui = useUiStore()
const { circlesQuery, friends } = useFriends()
const friend = computed(() => friends.value?.find(({ key }) => key === props.friendKey))

const money = (amount: bigint, currency: string) => formatMoney(amount < 0n ? -amount : amount, currency)
/** One block for each currency that has something to settle, also when it adds up to nothing. */
const balances = computed(() => {
  const { value } = friend
  if (!value) return []
  return [...new Set(value.groups.filter((group) => group.amount !== 0n).map((group) => group.currency))].map((currency) => ({
    currency,
    amount: value.totals.find((total) => total.currency === currency)?.amount ?? 0n,
    canSettle: openGroupsIn(value, currency).length > 0,
  }))
})
const groups = computed(() => [...(friend.value?.groups ?? [])].sort((a, b) => Number(b.amount !== 0n) - Number(a.amount !== 0n)))
const groupText = ({ amount, isArchived }: SharedGroup) =>
  [amount === 0n ? 'Settled up' : amount > 0n ? 'Owes you' : 'You owe', isArchived && 'Archived'].filter(Boolean).join(' · ')

const currency = ref('INR')
const settleOpen = ref(false)
function settle(code: string) {
  currency.value = code
  settleOpen.value = true
}
// After a payment in a UPI app, the user still has to say whether it went through.
if (readPendingPayments(props.friendKey)) settle('INR')

const asking = computed(() => balances.value.find((row) => row.currency === currency.value))
const askOpen = ref(false)
function ask(code: string) {
  currency.value = code
  askOpen.value = true
}
/** The note in the app is about one group, so it is the one with the most to pay. */
const owedGroup = computed(() =>
  friend.value && openGroupsIn(friend.value, currency.value).filter((group) => group.amount > 0n).sort((a, b) => (a.amount > b.amount ? -1 : 1))[0])

async function onRecorded() {
  settleOpen.value = false
  ui.showToast('Payment recorded')
  ui.celebrate()
  await reload(['friends'], ['groups'], ['group'])
}
</script>

<template>
  <div class="page narrow">
    <template v-if="friend">
      <PageHeader :title="friend.name" parent="/friends" />
      <div class="stack">
        <HeroCard>
          <MemberAvatar :name="friend.name" :avatar="friend.avatar" :size="56" class="face" />
          <p v-if="balances.length === 0" class="heading-1 pt-2">You are settled up</p>
          <div v-for="balance in balances" :key="balance.currency" class="balance">
            <template v-if="balance.amount !== 0n">
              <p class="muted strong">{{ balance.amount > 0n ? `${friend.name} owes you` : `You owe ${friend.name}` }}</p>
              <HeroAmount :text="money(balance.amount, balance.currency)" />
            </template>
            <p v-else class="heading-2">What you owe each other in {{ balance.currency }} cancels out</p>
            <div v-if="balance.canSettle" class="actions actions-row">
              <v-btn v-if="balance.amount > 0n" variant="flat" :prepend-icon="mdiHandWave" @click="ask(balance.currency)">Ask for it</v-btn>
              <v-btn :variant="balance.amount > 0n ? 'tonal' : 'flat'" :prepend-icon="mdiHandCoin" @click="settle(balance.currency)">
                {{ balance.amount > 0n ? 'They paid me' : 'Settle up' }}
              </v-btn>
            </div>
          </div>
        </HeroCard>

        <section>
          <h2 class="section-title mt-0">Your groups together</h2>
          <ul class="card rows">
            <li v-for="group in groups" :key="group.groupId">
              <ListRow :title="group.groupName" :to="`/groups/${group.groupId}?tab=balances`">
                <template #start><IconTile :icon="GROUP_TYPES[group.type as GroupType].icon" :color="GROUP_TYPES[group.type as GroupType].color" /></template>
                {{ groupText(group) }}
                <template v-if="group.amount !== 0n" #end><strong class="money" :class="balanceColor(group.amount)">{{ money(group.amount, group.currency) }}</strong></template>
              </ListRow>
            </li>
          </ul>
        </section>
      </div>

      <AppDialog v-model="settleOpen" persistent>
        <SettleFriendForm :friend="friend" :currency="currency" @recorded="onRecorded" @cancel="settleOpen = false" />
      </AppDialog>
      <AskDialog
        v-if="asking" v-model="askOpen" :name="friend.name" :amount="asking.amount" :currency="currency" :group-name="groups.length === 1 ? groups[0]!.groupName : undefined"
        :member-id="friend.isGuest ? undefined : owedGroup?.friendId" />
    </template>
    <EmptyState
      v-else-if="friends" :icon="mdiAccountOff" title="Nobody here" text="You share no group with this person any more." action-text="Go to my friends" to="/friends" />
    <LoadError v-else-if="circlesQuery.isError.value" title="Your friend did not load" :error="circlesQuery.error.value" @retry="circlesQuery.refetch()" />
    <PageLoading v-else hero />
  </div>
</template>

<style scoped>
.face {
  float: right;
  margin-left: 16px;
}

.actions-row {
  clear: both;
  padding-top: 12px;
}

.balance + .balance {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
}
</style>
