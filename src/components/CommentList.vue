<script setup lang="ts">
import { mdiDelete, mdiSend } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { toMessage } from '@/api/errors'
import { addComment, deleteComment, fetchComments } from '@/api/expenses'
import type { Member } from '@/api/groups'
import { isOffline } from '@/connection'
import { formatTime } from '@/domain/dates'
import { reload } from '@/queryClient'
import MemberAvatar from './MemberAvatar.vue'

const props = defineProps<{ groupId: string; expenseId: string; members: Member[]; myId: string; readonly: boolean; nameOf: (memberId: string) => string }>()
const memberOf = (memberId: string) => props.members.find((member) => member.id === memberId)

const queryKey = computed(() => ['group', props.groupId, 'comments', props.expenseId])
const { data: comments, error: loadError } = useQuery({ queryKey, queryFn: () => fetchComments(props.expenseId), staleTime: 0 })
const refresh = () => reload(queryKey.value, ['group', props.groupId, 'activity'])

const error = ref('')
const onError = (cause: unknown) => (error.value = toMessage(cause))
const onMutate = () => (error.value = '')

const body = ref('')
// Kept until it is saved, so sending again after a lost reply adds one comment.
let newId = crypto.randomUUID()
const send = useMutation({
  mutationFn: (text: string) => addComment(newId, props.expenseId, text),
  onMutate,
  onSuccess: () => {
    body.value = ''
    newId = crypto.randomUUID()
    return refresh()
  },
  onError,
})
const remove = useMutation({ mutationFn: deleteComment, onMutate, onSuccess: refresh, onError })

function submit() {
  const text = body.value.trim()
  if (text) send.mutate(text)
}
</script>

<template>
  <section class="card pad">
    <h2 class="mb-3">Comments</h2>
    <v-alert v-if="error || (loadError && !comments)" type="error" class="mb-3" :text="error || toMessage(loadError)" />
    <p v-if="comments?.length === 0" class="muted mb-3">No comments yet.</p>
    <div v-for="comment in comments" :key="comment.id" class="d-flex align-start ga-3 mb-4">
      <MemberAvatar :name="memberOf(comment.member_id)?.display_name ?? '?'" :avatar="memberOf(comment.member_id)?.profiles?.avatar" :size="36" />
      <div class="body">
        <div class="small muted">{{ nameOf(comment.member_id) }} · {{ formatTime(comment.created_at) }}</div>
        <div>{{ comment.body }}</div>
      </div>
      <v-btn
        v-if="comment.member_id === myId && !readonly" :icon="mdiDelete" size="small" variant="text" aria-label="Delete comment"
        :disabled="remove.isPending.value || isOffline" @click="remove.mutate(comment.id)" />
    </div>
    <form v-if="!readonly" class="d-flex ga-2 align-center" @submit.prevent="submit">
      <v-text-field v-model="body" label="Add a comment" maxlength="500" autocomplete="off" density="comfortable" hide-details />
      <v-btn type="submit" :icon="mdiSend" variant="flat" color="primary" aria-label="Send comment" :disabled="!body.trim() || isOffline" :loading="send.isPending.value" />
    </form>
  </section>
</template>

<style scoped>
.body {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
