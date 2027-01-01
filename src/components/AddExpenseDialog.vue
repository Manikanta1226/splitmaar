<script setup lang="ts">
import AddExpensePanel from './AddExpensePanel.vue'
import AppSheet from './AppSheet.vue'

const open = defineModel<boolean>({ required: true })
</script>

<template>
  <AppSheet v-model="open" title="Add an expense">
    <AddExpensePanel @chosen="open = false" />
    <template #actions><v-btn variant="text" @click="open = false">Cancel</v-btn></template>
  </AppSheet>
</template>
