<script setup lang="ts">
import { mdiSwapHorizontal } from '@mdi/js'
import { computed, ref } from 'vue'
import { TRAVEL_CURRENCIES } from '@/domain/exchange'
import AppSheet from './AppSheet.vue'
import ChoiceChips from './ChoiceChips.vue'

// The currency of one bill. The usual one, the ones used before on this trip, and a list with the rest.
defineOptions({ inheritAttrs: false })
const chosen = defineModel<string>({ required: true })
const props = defineProps<{ own: string; recent: string[] }>()

const open = ref(false)
const near = computed(() => [...new Set([props.own, ...props.recent.slice(0, 3), chosen.value])].map((code) => ({ value: code, title: code })))
const rest = computed(() => Object.entries(TRAVEL_CURRENCIES).filter(([code]) => !near.value.some((row) => row.value === code)))
function pick(code: string) {
  chosen.value = code
  open.value = false
}
</script>

<template>
  <div v-bind="$attrs" class="d-flex flex-wrap align-center ga-2">
    <template v-if="near.length > 1">
      <span class="small muted" aria-hidden="true">Paid in</span>
      <ChoiceChips v-model="chosen" label="Paid in" :items="near" />
    </template>
    <v-btn variant="text" color="primary" :class="{ 'ml-n2': near.length === 1 }" :prepend-icon="near.length > 1 ? undefined : mdiSwapHorizontal" aria-haspopup="dialog" @click="open = true">
      {{ near.length > 1 ? 'Other' : 'Paid in another currency' }}
    </v-btn>
  </div>
  <AppSheet v-model="open" title="Paid in">
    <ul class="currencies">
      <li v-for="[code, name] in rest" :key="code">
        <button type="button" class="currency press" @click="pick(code)"><strong class="code">{{ code }}</strong>{{ name }}</button>
      </li>
    </ul>
    <template #actions><v-btn variant="text" @click="open = false">Cancel</v-btn></template>
  </AppSheet>
</template>

<style scoped>
.currencies {
  list-style: none;
  padding: 0;
  margin-inline: -12px;
}

.currency {
  width: 100%;
  min-height: 48px;
  padding: 6px 12px;
  border-radius: 14px;
  text-align: left;
}

.currency:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.code {
  display: inline-block;
  min-width: 56px;
}
</style>
