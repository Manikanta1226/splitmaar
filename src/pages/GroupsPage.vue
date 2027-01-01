<script setup lang="ts">
import { mdiAccountGroup, mdiPlus, mdiSwapHorizontal, mdiTicketConfirmationOutline } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import GroupFormDialog from '@/components/GroupFormDialog.vue'
import GroupRow from '@/components/GroupRow.vue'
import GroupsSwitch from '@/components/GroupsSwitch.vue'
import GroupTotals from '@/components/GroupTotals.vue'
import JoinDialog from '@/components/JoinDialog.vue'
import LoadError from '@/components/LoadError.vue'
import MainHeader from '@/components/MainHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import { useGroups } from '@/composables/useGroups'
import { reload } from '@/queryClient'

const router = useRouter()
const { groupsQuery, groups } = useGroups()

const sections = computed(() =>
  [
    { title: 'Your groups', groups: groups.value?.filter((group) => !group.archived_at) ?? [] },
    { title: 'Archived', groups: groups.value?.filter((group) => group.archived_at) ?? [] },
  ].filter((section) => section.groups.length > 0),
)

const createOpen = ref(false)
const joinOpen = ref(false)

async function onCreated(groupId: string) {
  await reload(['groups'])
  await router.push(`/groups/${groupId}`)
}
</script>

<template>
  <div class="page">
    <MainHeader title="Groups" />
    <GroupsSwitch />

    <div class="actions mb-4">
      <v-btn color="primary" variant="flat" size="large" :prepend-icon="mdiPlus" @click="createOpen = true">New group</v-btn>
      <v-btn color="primary" variant="tonal" size="large" :prepend-icon="mdiTicketConfirmationOutline" @click="joinOpen = true">Join with a code</v-btn>
    </div>

    <PageLoading v-if="groupsQuery.isPending.value" />
    <LoadError v-else-if="!groups" title="Your groups did not load" :error="groupsQuery.error.value" @retry="groupsQuery.refetch()" />
    <EmptyState
      v-else-if="groups.length === 0" class="card" :icon="mdiAccountGroup" title="No groups yet"
      text="Create a group for a trip, your home or friends, and split what you spend together." />

    <div v-else class="columns lists">
      <GroupTotals :groups="groups" class="totals" />
      <div class="stack">
        <section v-for="section in sections" :key="section.title">
          <h2 class="section-title mt-0">{{ section.title }}</h2>
          <ul class="card rows">
            <li v-for="group in section.groups" :key="group.id"><GroupRow :group="group" /></li>
          </ul>
        </section>
      </div>
    </div>

    <p v-if="groups" class="text-center mt-4">
      <RouterLink to="/groups/import" class="link"><v-icon :icon="mdiSwapHorizontal" size="20" class="mr-2" />Bring a group from Splitwise</RouterLink>
    </p>

    <GroupFormDialog v-model="createOpen" @saved="onCreated" />
    <JoinDialog v-model="joinOpen" />
  </div>
</template>

<style scoped>
@media (min-width: 960px) {
  .lists {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  }

  .totals {
    order: 2;
    margin-top: 40px;
  }
}
</style>
