<script setup lang="ts" generic="Value extends string">
import { useId } from 'vue'
import MemberAvatar from './MemberAvatar.vue'

// Pick one of a few with one tap. These are real radio buttons, so arrow keys and screen readers work.
const chosen = defineModel<Value>({ required: true })
defineProps<{
  label: string
  items: { value: Value; title: string; icon?: string; person?: { name: string; avatar?: string | null } }[]
  /** Equal columns with the icon above the text, so that every choice is in view. */
  tiles?: boolean
}>()
const name = useId()
</script>

<template>
  <div class="chips" :class="{ 'chips-tiles': tiles }" role="radiogroup" :aria-label="label">
    <label v-for="item in items" :key="item.value" class="chip focus-ring" :class="{ chosen: item.value === chosen, 'chip-person': item.person }">
      <input v-model="chosen" type="radio" :name="name" :value="item.value" />
      <MemberAvatar v-if="item.person" :name="item.person.name" :avatar="item.person.avatar" :size="28" />
      <v-icon v-else-if="item.icon" :icon="item.icon" size="20" />
      <span>{{ item.title }}</span>
    </label>
  </div>
</template>
