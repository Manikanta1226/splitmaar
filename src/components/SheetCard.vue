<script setup lang="ts">
// The inside of a dialog: a title, a part that scrolls, and buttons that are always in view.
/** form: a submit button in the actions sends it, and so does Enter in a field. */
defineProps<{ title: string; form?: boolean }>()
defineEmits<{ submit: [] }>()
</script>

<template>
  <component :is="form ? 'form' : 'div'" class="sheet card" :novalidate="form || undefined" @submit.prevent="$emit('submit')">
    <h2 class="title">{{ title }}</h2>
    <div class="body"><slot /></div>
    <div v-if="$slots.notice" class="notice"><slot name="notice" /></div>
    <div v-if="$slots.actions" class="buttons"><slot name="actions" /></div>
  </component>
</template>

<style scoped>
.sheet {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  max-height: 100%;
  overflow: hidden;
}

.title {
  flex: none;
  padding: 24px 24px 4px;
  font-size: 1.375rem;
  line-height: 1.25;
  font-weight: 700;
  font-stretch: 110%;
  overflow-wrap: anywhere;
}

.body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 24px;
}

.notice {
  flex: none;
  padding: 0 24px;
}

.buttons {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 12px 20px calc(20px + var(--safe-bottom));
}
</style>
