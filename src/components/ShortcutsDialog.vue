<script setup lang="ts">
import { areShortcutsOn, SHORTCUTS, turnShortcuts } from '@/composables/useShortcuts'
import AppSheet from './AppSheet.vue'

const open = defineModel<boolean>({ required: true })
</script>

<template>
  <AppSheet v-model="open" title="Keyboard shortcuts">
    <dl class="keys" :class="{ off: !areShortcutsOn }">
      <div v-for="{ keys, title } in SHORTCUTS" :key="title" class="line">
        <dt>{{ title }}</dt>
        <dd><template v-for="(key, index) in keys" :key="index">{{ index > 0 ? ' then ' : '' }}<kbd>{{ key }}</kbd></template></dd>
      </div>
    </dl>
    <v-switch :model-value="areShortcutsOn" label="Use shortcuts" hide-details class="mt-2" @update:model-value="turnShortcuts(Boolean($event))" />
    <template #actions><v-btn variant="text" @click="open = false">Close</v-btn></template>
  </AppSheet>
</template>

<style scoped>
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
}

.line + .line {
  border-top: 1px solid var(--line);
}

.off {
  opacity: 0.75;
}

kbd {
  display: inline-block;
  min-width: 28px;
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-bottom-width: 2px;
  border-radius: 8px;
  font-family: inherit;
  font-weight: 650;
  text-align: center;
  background: rgb(var(--v-theme-soft));
}
</style>
