<script setup lang="ts">
import { mdiCloudAlertOutline } from '@mdi/js'
import { toMessage } from '@/api/errors'
import EmptyState from './EmptyState.vue'

defineProps<{ title: string; error: unknown }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <EmptyState role="alert" :icon="mdiCloudAlertOutline" :title="title" :text="toMessage(error)" action-text="Try again" @action="$emit('retry')" />
</template>
