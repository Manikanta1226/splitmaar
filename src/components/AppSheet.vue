<script setup lang="ts">
import AppDialog from './AppDialog.vue'
import SheetCard from './SheetCard.vue'

// The usual dialog.
const open = defineModel<boolean>({ required: true })
defineProps<{ title: string; form?: boolean; persistent?: boolean }>()
defineEmits<{ submit: [] }>()
</script>

<template>
  <AppDialog v-model="open" :persistent="persistent">
    <SheetCard :title="title" :form="form" @submit="$emit('submit')">
      <slot />
      <template v-if="$slots.actions" #actions><slot name="actions" /></template>
    </SheetCard>
  </AppDialog>
</template>
