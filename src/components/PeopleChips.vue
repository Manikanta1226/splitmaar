<script setup lang="ts">
import type { Person } from './SplitEditor.vue'
import MemberAvatar from './MemberAvatar.vue'

// Pick any number of people.
const chosen = defineModel<string[]>({ required: true })
defineProps<{ label: string; people: Person[] }>()
</script>

<template>
  <div class="chips" role="group" :aria-label="label">
    <label v-for="person in people" :key="person.id" class="chip chip-person focus-ring" :class="{ chosen: chosen.includes(person.id) }">
      <input v-model="chosen" type="checkbox" :value="person.id" />
      <MemberAvatar :name="person.fullName" :avatar="person.avatar" :size="28" />
      <span>{{ person.name }}</span>
    </label>
  </div>
</template>
