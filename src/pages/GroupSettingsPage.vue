<script setup lang="ts">
import { mdiAccountOff, mdiAccountPlus, mdiAccountRemove, mdiLinkVariant } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { toMessage } from '@/api/errors'
import { addGuest, removeMember, updateGroup, type Member } from '@/api/groups'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import GroupFormDialog from '@/components/GroupFormDialog.vue'
import InviteDialog from '@/components/InviteDialog.vue'
import IconTile from '@/components/IconTile.vue'
import ListRow from '@/components/ListRow.vue'
import LoadError from '@/components/LoadError.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import { useGroup } from '@/composables/useGroup'
import { GROUP_TYPES } from '@/labels'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ groupId: string }>()
const router = useRouter()
const ui = useUiStore()
const { groupQuery, group, activeMembers, me, refreshGroup } = useGroup(() => props.groupId)

const isOwner = computed(() => me.value?.role === 'owner')
const isReadOnly = computed(() => Boolean(group.value?.archived_at))
/** The group cannot be opened by anyone once the last account leaves, so it is deleted. */
const isLastAccount = computed(() => activeMembers.value.filter((member) => member.user_id).length === 1)

const error = ref('')
const onError = (cause: unknown) => (error.value = toMessage(cause))
const onMutate = () => (error.value = '')

// Members --------------------------------------------------------------------

function roleOf(member: Member): string {
  const labels = [member.id === me.value?.id && 'You', member.role === 'owner' && 'Owner', !member.user_id && 'Guest without an account']
  return labels.filter(Boolean).join(' · ')
}

const inviteOpen = ref(false)
const invitedGuest = shallowRef<Member>()
function invite(guest?: Member) {
  invitedGuest.value = guest
  inviteOpen.value = true
}

const guestName = ref('')
// Kept until the guest is saved, so pressing Add again after a lost reply adds one guest.
let guestId = crypto.randomUUID()
const guest = useMutation({
  mutationFn: (name: string) => addGuest(guestId, props.groupId, name),
  onMutate,
  onSuccess: async () => {
    ui.showToast(`${guestName.value.trim()} added`)
    guestName.value = ''
    guestId = crypto.randomUUID()
    await refreshGroup()
  },
  onError,
})
function submitGuest() {
  const name = guestName.value.trim()
  if (name) guest.mutate(name)
}

const removeOpen = ref(false)
const removing = shallowRef<Member>()
function askToRemove(member: Member) {
  removing.value = member
  removeOpen.value = true
}
async function remove() {
  await removeMember(removing.value!.id)
  await refreshGroup()
}

// Group ----------------------------------------------------------------------

const detailsOpen = ref(false)
const archive = useMutation({
  mutationFn: (archived: boolean) => updateGroup(props.groupId, { archived }),
  onMutate,
  onSuccess: refreshGroup,
  onError,
})

const leaveOpen = ref(false)
async function leave() {
  await removeMember(me.value!.id)
  await router.replace('/groups')
}
</script>

<template>
  <div class="page">
    <PageHeader title="Members and settings" :parent="`/groups/${groupId}`" />
    <template v-if="group && me">
      <v-alert v-if="error" type="error" class="mb-4" closable :text="error" @click:close="error = ''" />
      <div class="columns">
        <section>
          <div class="section-title mt-0">
            <h2>Members</h2>
            <span class="muted">{{ activeMembers.length }}</span>
          </div>
          <ul class="card rows">
            <li v-for="member in activeMembers" :key="member.id">
              <ListRow :title="member.display_name">
                <template #start><MemberAvatar :name="member.display_name" :avatar="member.profiles?.avatar" /></template>
                <template v-if="roleOf(member)" #default>{{ roleOf(member) }}</template>
                <template v-if="!isReadOnly || isOwner" #end>
                  <v-btn
                    v-if="!member.user_id && !isReadOnly" :icon="mdiLinkVariant" variant="text"
                    :aria-label="`Invite ${member.display_name} to take over this guest`" @click="invite(member)" />
                  <v-btn
                    v-if="isOwner && member.id !== me.id" :icon="mdiAccountRemove" variant="text" :aria-label="`Remove ${member.display_name}`"
                    @click="askToRemove(member)" />
                </template>
              </ListRow>
            </li>
          </ul>
        </section>

        <div class="stack">
          <section v-if="!isReadOnly" class="card pad">
            <h2>Add people</h2>
            <p class="muted mb-4">Send friends a link, or add someone who does not use the app.</p>
            <v-btn color="primary" variant="flat" size="large" block :prepend-icon="mdiAccountPlus" class="mb-5" @click="invite()">Invite people</v-btn>
            <form class="d-flex ga-2" @submit.prevent="submitGuest">
              <v-text-field v-model="guestName" label="Name of a guest" maxlength="50" density="comfortable" hide-details />
              <v-btn type="submit" variant="tonal" color="primary" height="48" :disabled="!guestName.trim()" :loading="guest.isPending.value">Add</v-btn>
            </form>
            <p class="small muted mt-2">A guest has no account. You can send them a link later to take over.</p>
          </section>

          <section class="card pad">
            <div class="d-flex align-center ga-4 mb-4">
              <IconTile :icon="GROUP_TYPES[group.type].icon" :color="GROUP_TYPES[group.type].color" />
              <div class="group">
                <h2>{{ group.name }}</h2>
                <p class="small muted">{{ GROUP_TYPES[group.type].title }} · {{ group.currency }}</p>
              </div>
            </div>
            <div v-if="isOwner" class="actions">
              <v-btn v-if="!isReadOnly" variant="tonal" color="primary" @click="detailsOpen = true">Edit details</v-btn>
              <v-btn variant="tonal" color="primary" :loading="archive.isPending.value" @click="archive.mutate(!isReadOnly)">
                {{ isReadOnly ? 'Bring back from archive' : 'Archive group' }}
              </v-btn>
            </div>
            <p v-else class="muted">Only the owner can change these, archive the group or remove members.</p>
          </section>

          <div><v-btn color="error" variant="text" @click="leaveOpen = true">Leave group</v-btn></div>
        </div>
      </div>

      <InviteDialog v-model="inviteOpen" :group="group" :guest="invitedGuest" />
      <GroupFormDialog v-model="detailsOpen" :group="group" @saved="refreshGroup" />
      <ConfirmDialog
        v-model="removeOpen" :title="`Remove ${removing?.display_name}?`" confirm-text="Remove" :action="remove"
        text="Their past expenses stay in the group. All open invite links stop working, so you may need to send new ones." />
      <ConfirmDialog
        v-model="leaveOpen" :title="`Leave ${group.name}?`" confirm-text="Leave" :action="leave"
        :text="isLastAccount
          ? 'You are the last member with an account, so the group and all its expenses will be deleted.'
          : 'You will no longer see this group. You need a new invite to come back.'" />
    </template>

    <PageLoading v-else-if="groupQuery.isPending.value" />
    <EmptyState
      v-else-if="group === null" :icon="mdiAccountOff" title="Group not found" text="It was deleted, or you are not a member of it." action-text="Go to my groups"
      to="/groups" />
    <LoadError v-else title="The group did not load" :error="groupQuery.error.value" @retry="groupQuery.refetch()" />
  </div>
</template>

<style scoped>
.group {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
