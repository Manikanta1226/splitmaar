<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { ref, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import { createGroup, updateGroup, type Group, type GroupDetails, type GroupType } from '@/api/groups'
import type { CurrencyCode } from '@/api/profile'
import { useProfile } from '@/composables/useProfile'
import { formSchema } from '@/formSchema'
import { CURRENCIES, GROUP_TYPES } from '@/labels'
import AppSheet from './AppSheet.vue'
import ChoiceChips from './ChoiceChips.vue'

// Creates a group, or changes the one that is passed in.
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ group?: Group }>()
const emit = defineEmits<{ saved: [groupId: string] }>()

const TYPES = Object.entries(GROUP_TYPES).map(([value, { title, icon }]) => ({ value: value as GroupType, title, icon }))
const { profile } = useProfile()

const { defineField, handleSubmit, resetForm } = useForm({
  validationSchema: formSchema(
    z.object({
      name: z.string().trim().min(1, 'Enter a name').max(60, 'Use at most 60 characters'),
      type: z.enum(Object.keys(GROUP_TYPES) as GroupType[]),
      currency: z.enum(CURRENCIES),
    }),
  ),
  initialValues: { name: '', type: 'trip' as GroupType, currency: 'INR' as CurrencyCode },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [name, nameProps] = defineField('name', fieldOptions)
const [type] = defineField('type')
const [currency, currencyProps] = defineField('currency', fieldOptions)

let newId = ''
const error = ref('')
watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    newId = crypto.randomUUID()
    error.value = ''
    const { group } = props
    resetForm({
      values: group
        ? { name: group.name, type: group.type, currency: group.currency }
        : { name: '', type: 'trip', currency: profile.value?.default_currency ?? 'INR' },
    })
  },
  { immediate: true },
)

const save = useMutation({
  mutationFn: async (details: GroupDetails) => {
    if (props.group) await updateGroup(props.group.id, details)
    else await createGroup(newId, details)
    return props.group?.id ?? newId
  },
  onMutate: () => (error.value = ''),
  onSuccess: (groupId) => {
    open.value = false
    emit('saved', groupId)
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
const submit = handleSubmit((values) => save.mutate(values))
</script>

<template>
  <AppSheet v-model="open" :title="group ? 'Group details' : 'New group'" form @submit="submit">
    <v-alert v-if="error" type="error" class="mb-4" :text="error" />
    <v-text-field v-model="name" v-bind="nameProps" label="Group name" placeholder="Goa trip" autocomplete="off" autofocus class="mb-1" />
    <ChoiceChips v-model="type" label="Type" :items="TYPES" tiles class="mb-5" />
    <v-select
      v-model="currency" v-bind="currencyProps" :items="CURRENCIES" label="Currency" hint="Cannot change after the first expense" persistent-hint />
    <template #actions>
      <v-btn variant="text" @click="open = false">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="save.isPending.value">{{ group ? 'Save' : 'Create group' }}</v-btn>
    </template>
  </AppSheet>
</template>
