<script setup lang="ts">
import { mdiAccountHeart, mdiAccountPlus } from '@mdi/js'
import { computed, ref } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import FriendBalance from '@/components/FriendBalance.vue'
import GroupsSwitch from '@/components/GroupsSwitch.vue'
import ListRow from '@/components/ListRow.vue'
import LoadError from '@/components/LoadError.vue'
import MainHeader from '@/components/MainHeader.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageLoading from '@/components/PageLoading.vue'
import SplitWithDialog from '@/components/SplitWithDialog.vue'
import { useFriends } from '@/composables/useFriends'
import { isOpen, type Friend } from '@/domain/friends'

const { circlesQuery, friends } = useFriends()
const sections = computed(() =>
  [
    { title: 'To settle', friends: friends.value?.filter(isOpen) ?? [] },
    { title: 'Settled up', friends: friends.value?.filter((friend) => !isOpen(friend)) ?? [] },
  ].filter((section) => section.friends.length > 0),
)
const detailsOf = ({ groups, isGuest }: Friend) => `${isGuest ? 'Guest in ' : ''}${groups.length === 1 ? groups[0]!.groupName : `${groups.length} groups together`}`
const newOpen = ref(false)
</script>

<template>
  <div class="page middle">
    <MainHeader title="Friends" />
    <GroupsSwitch />
    <div class="mb-4"><v-btn color="primary" variant="flat" size="large" :prepend-icon="mdiAccountPlus" @click="newOpen = true">Split with one person</v-btn></div>

    <PageLoading v-if="circlesQuery.isPending.value" />
    <LoadError v-else-if="!friends" title="Your friends did not load" :error="circlesQuery.error.value" @retry="circlesQuery.refetch()" />
    <EmptyState
      v-else-if="friends.length === 0" class="card" :icon="mdiAccountHeart" title="No friends yet"
      text="Everyone you share a group with is here, with one balance for all your groups together." />
    <div v-else class="stack">
      <section v-for="section in sections" :key="section.title">
        <h2 class="section-title mt-0">{{ section.title }}</h2>
        <ul class="card rows">
          <li v-for="friend in section.friends" :key="friend.key">
            <ListRow :title="friend.name" :to="`/friends/${friend.key}`">
              <template #start><MemberAvatar :name="friend.name" :avatar="friend.avatar" :size="48" /></template>
              {{ detailsOf(friend) }}
              <template #end><FriendBalance :friend="friend" /></template>
            </ListRow>
          </li>
        </ul>
      </section>
    </div>
    <SplitWithDialog v-model="newOpen" />
  </div>
</template>

<style scoped>
.middle {
  max-width: 800px;
}
</style>
