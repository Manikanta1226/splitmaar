<script setup lang="ts">
import { mdiLinkOff } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { toMessage } from '@/api/errors'
import { joinGroup, previewInvite } from '@/api/groups'
import EmptyState from '@/components/EmptyState.vue'
import HeroCard from '@/components/HeroCard.vue'
import IconTile from '@/components/IconTile.vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import { GROUP_TYPES } from '@/labels'
import { reload } from '@/queryClient'

const props = defineProps<{ code: string }>()
const router = useRouter()

const { data: invite, error: loadError, isPending, refetch } = useQuery({
  queryKey: computed(() => ['invite', props.code]),
  queryFn: () => previewInvite(props.code),
  staleTime: 0,
})
const isInvalid = computed(() => (loadError.value as { code?: string } | null)?.code === 'SK006')

const error = ref('')
const join = useMutation({
  mutationFn: () => joinGroup(props.code),
  onMutate: () => (error.value = ''),
  onSuccess: async (groupId) => {
    await reload(['groups'])
    await router.replace(`/groups/${groupId}`)
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Join a group" parent="/groups" />
    <PageLoading v-if="isPending" hero :rows="1" />
    <EmptyState
      v-else-if="isInvalid" :icon="mdiLinkOff" title="This invite does not work" :text="toMessage(loadError)" action-text="Go to my groups" to="/groups" />
    <LoadError v-else-if="!invite" title="The invite did not load" :error="loadError" @retry="refetch()" />

    <HeroCard v-else>
      <div class="invite">
        <IconTile :icon="GROUP_TYPES[invite.group_type].icon" :color="GROUP_TYPES[invite.group_type].color" :size="72" />
        <h2 class="name">{{ invite.group_name }}</h2>
        <p class="muted mb-3">{{ invite.member_count }} {{ invite.member_count === 1 ? 'person' : 'people' }}</p>

        <v-alert v-if="error" type="error" variant="flat" class="mb-4 text-left" :text="error" />
        <template v-if="invite.is_member">
          <p class="mb-4">You are already in this group.</p>
          <v-btn variant="flat" size="x-large" block :to="`/groups/${invite.group_id}`" replace>Open the group</v-btn>
        </template>
        <template v-else>
          <p v-if="invite.guest_name" class="mb-4">
            You were added as the guest “{{ invite.guest_name }}”. When you join, those expenses become yours.
          </p>
          <v-btn variant="flat" size="x-large" block :loading="join.isPending.value" @click="join.mutate()">Join group</v-btn>
        </template>
      </div>
    </HeroCard>
  </div>
</template>

<style scoped>
.invite {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 0;
  text-align: center;
}

.name {
  margin-top: 12px;
  font-size: 1.75rem;
  line-height: 1.2;
  font-weight: 750;
  font-stretch: 114%;
  overflow-wrap: anywhere;
}
</style>
