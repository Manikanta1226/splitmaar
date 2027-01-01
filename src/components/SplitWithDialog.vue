<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { toMessage } from '@/api/errors'
import { addGuest, createGroup } from '@/api/groups'
import { useProfile } from '@/composables/useProfile'
import { reload } from '@/queryClient'
import AppSheet from './AppSheet.vue'

// For two people a name is enough: the app makes the group, and then the link that lets the other one take over their place.
const open = defineModel<boolean>({ required: true })
const router = useRouter()
const { profile } = useProfile()

const name = ref('')
let ids = { group: '', guest: '' }
const save = useMutation({
  mutationFn: async () => {
    const other = name.value.trim()
    const mine = profile.value?.display_name.split(' ')[0] ?? 'Me'
    await createGroup(ids.group, { name: `${mine} & ${other}`.slice(0, 60), type: 'other', currency: profile.value?.default_currency ?? 'INR' })
    await addGuest(ids.guest, ids.group, other)
  },
  onSuccess: async () => {
    await reload(['groups'], ['friends'])
    open.value = false
    await router.push(`/groups/${ids.group}?invite=${ids.guest}`)
  },
})
watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = ''
  ids = { group: crypto.randomUUID(), guest: crypto.randomUUID() }
  save.reset()
})
</script>

<template>
  <AppSheet v-model="open" title="Split with one person" form @submit="name.trim() && save.mutate()">
    <v-alert v-if="save.error.value" type="error" class="mb-4" :text="toMessage(save.error.value)" />
    <v-text-field v-model="name" label="Their name" placeholder="Bala" maxlength="50" autocomplete="off" autofocus hide-details class="mb-3" />
    <p class="small muted">You can add expenses right away. Send them the link when you like, and they see everything.</p>
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :disabled="!name.trim()" :loading="save.isPending.value">Start</v-btn>
    </template>
  </AppSheet>
</template>
