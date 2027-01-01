<script setup lang="ts">
import { mdiDiceMultiple } from '@mdi/js'
import { computed, ref } from 'vue'
import type { Member } from '@/api/groups'
import { nextPayer } from '@/domain/nextPayer'
import MemberAvatar from './MemberAvatar.vue'
import WheelDialog from './WheelDialog.vue'

// Settles the usual question at the end of a dinner.
const props = defineProps<{ members: Member[]; balances: ReadonlyMap<string, bigint>; nameOf: (memberId: string) => string; me: Member }>()

const next = computed(() => {
  const id = nextPayer(props.members.map((member) => member.id), props.balances)
  return props.members.find((member) => member.id === id)
})
const open = ref(false)
</script>

<template>
  <section class="card pad" aria-labelledby="next-title">
    <h2 id="next-title" class="mb-3">Who pays next?</h2>
    <div class="next">
      <MemberAvatar v-if="next" :name="next.display_name" :avatar="next.profiles?.avatar" />
      <p class="text">
        <template v-if="next"><strong>{{ nameOf(next.id) }}</strong>, because {{ next.id === me.id ? 'you owe' : 'they owe' }} the group the most.</template>
        <template v-else>Everyone is even, so let the wheel decide.</template>
      </p>
      <v-btn variant="tonal" color="primary" :prepend-icon="mdiDiceMultiple" @click="open = true">Spin the wheel</v-btn>
    </div>
    <WheelDialog v-model="open" :people="members.map((member) => ({ id: member.id, name: nameOf(member.id) }))" />
  </section>
</template>

<style scoped>
.next {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.text {
  flex: 1 1 160px;
  min-width: 0;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
</style>
