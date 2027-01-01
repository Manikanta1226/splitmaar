<script setup lang="ts">
import { mdiAccountOff, mdiArchive, mdiChartDonut, mdiCog } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { markRead } from '@/api/notifications'
import ActivityList from '@/components/ActivityList.vue'
import EmptyState from '@/components/EmptyState.vue'
import ExpenseList from '@/components/ExpenseList.vue'
import GroupBalances from '@/components/GroupBalances.vue'
import GroupBudgetCard from '@/components/GroupBudgetCard.vue'
import GroupHero from '@/components/GroupHero.vue'
import InviteDialog from '@/components/InviteDialog.vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import RepeatList from '@/components/RepeatList.vue'
import { useGroup } from '@/composables/useGroup'
import { useGroups } from '@/composables/useGroups'
import { useLiveGroup } from '@/composables/useLiveGroup'
import { isOffline } from '@/connection'
import type { Transfer } from '@/domain/balances'
import { readPendingPayments } from '@/platform/upi'
import { reload } from '@/queryClient'

const props = defineProps<{ groupId: string }>()
const route = useRoute()
const router = useRouter()
const { groupQuery, group, activeMembers, me, nameOf, refreshGroup } = useGroup(() => props.groupId)
useLiveGroup(() => props.groupId)

const inviteOpen = ref(false)
/** Right after "Split with one person": the link for that person. */
const invitedGuest = computed(() => activeMembers.value.find((member) => member.id === route.query.invite && !member.user_id))
watch(invitedGuest, (guest) => { if (guest) inviteOpen.value = true }, { immediate: true })
watch(inviteOpen, (isOpen) => { if (!isOpen && route.query.invite) void router.replace({ query: { ...route.query, invite: undefined } }) })

// Kept in the address, so going back from an expense returns to the same tab.
const tab = computed({
  get: () => (route.query.tab === 'activity' || route.query.tab === 'balances' ? route.query.tab : 'expenses'),
  set: (value) => void router.replace({ query: value === 'expenses' ? {} : { tab: value } }),
})

const settleOpen = ref(false)
/** The suggested payment to start from, if one was chosen. */
const settleStart = ref<Transfer>()
function settle(start?: Transfer) {
  settleStart.value = start
  tab.value = 'balances'
  settleOpen.value = true
}
// After a payment in a UPI app, the user still has to say whether it went through.
watch(() => me.value?.id, (id) => { if (id && readPendingPayments(id)) settle() }, { immediate: true })

// Whoever has the group open has seen what is new in it.
const { groups } = useGroups()
watch([() => groups.value?.find(({ id }) => id === props.groupId)?.unread, isOffline], async ([unread, offline]) => {
  if (!unread || offline) return
  try {
    await markRead({ groupId: props.groupId })
    await reload(['groups'], ['notifications'])
  } catch {
    // Not worth a message: the number stays until the next visit.
  }
}, { immediate: true })
</script>

<template>
  <div class="page">
    <template v-if="group && me">
      <PageHeader :title="group.name" parent="/groups">
        <v-btn :icon="mdiChartDonut" variant="text" aria-label="Statistics" :to="`/groups/${groupId}/stats`" />
        <v-btn :icon="mdiCog" variant="text" aria-label="Members and settings" :to="`/groups/${groupId}/settings`" />
      </PageHeader>
      <v-alert v-if="group.archived_at" :icon="mdiArchive" type="info" class="mb-4" text="This group is archived. You can look, but not change anything." />

      <div class="group">
        <GroupHero :group="group" :me="me" :members="activeMembers" class="hero" @settle="settle()" @invite="inviteOpen = true" />
        <div class="lists">
          <v-tabs v-model="tab" class="segments mb-4" grow>
            <v-tab value="expenses">Expenses</v-tab>
            <v-tab value="balances">Balances</v-tab>
            <v-tab value="activity">Activity</v-tab>
          </v-tabs>
          <v-tabs-window v-model="tab">
            <v-tabs-window-item value="expenses">
              <div class="extras">
                <GroupBudgetCard :group="group" @changed="refreshGroup" />
                <RepeatList :group="group" @changed="refreshGroup" />
              </div>
              <ExpenseList :group="group" :me="me" :member-count="activeMembers.length" :name-of="nameOf" @invite="inviteOpen = true" />
            </v-tabs-window-item>
            <v-tabs-window-item value="balances">
              <GroupBalances
                v-model:settle-open="settleOpen" :settle-start="settleStart" :group="group" :me="me" :name-of="nameOf" @settle="settle"
                @changed="refreshGroup" />
            </v-tabs-window-item>
            <v-tabs-window-item value="activity">
              <ActivityList :group="group" :me="me" :name-of="nameOf" />
            </v-tabs-window-item>
          </v-tabs-window>
        </div>
      </div>

      <InviteDialog v-if="!group.archived_at" v-model="inviteOpen" :group="group" :guest="invitedGuest" />
    </template>

    <PageLoading v-else-if="groupQuery.isPending.value" hero />
    <EmptyState
      v-else-if="group === null" :icon="mdiAccountOff" title="Group not found" text="It was deleted, or you are not a member of it."
      action-text="Go to my groups" to="/groups" />
    <LoadError v-else title="The group did not load" :error="groupQuery.error.value" @retry="groupQuery.refetch()" />
  </div>
</template>

<style scoped>
.group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.extras > :deep(*) {
  margin-bottom: 16px;
}

/* The balance stays in view next to a long list. */
@media (min-width: 1100px) {
  .group {
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: 24px;
    align-items: start;
  }

  .hero {
    order: 2;
    position: sticky;
    top: 32px;
  }
}
</style>
