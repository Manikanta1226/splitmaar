<script setup lang="ts">
import { computed, onMounted, useId, useTemplateRef } from 'vue'
import { formatMoney } from '@/domain/money'

// The amount of an expense or a payment, as large as it is important.
const text = defineModel<string>({ required: true })
const props = withDefaults(defineProps<{ label?: string; currency: string; errorMessages?: string[]; hint?: string; focus?: boolean }>(), {
  label: 'Amount', errorMessages: () => [], hint: '',
})

const id = useId()
const input = useTemplateRef<HTMLInputElement>('input')
const symbol = computed(() => formatMoney(0n, props.currency).replace(/[\d.,\s]/g, ''))
const message = computed(() => props.errorMessages[0] ?? props.hint)
/** The field is as wide as its text, which keeps the symbol next to the number. A point or a comma is half as wide as a digit. */
const width = computed(() => `${[...text.value].reduce((sum, character) => sum + (/\d/.test(character) ? 1 : 0.5), 0.3)}ch`)

onMounted(() => { if (props.focus) input.value?.focus() })
</script>

<template>
  <div class="amount" @click="input?.focus()">
    <label :for="id" class="small muted strong">{{ label }}</label>
    <div class="number" :class="{ wrong: errorMessages.length }" :style="{ '--length': text.length + 1 }">
      <span class="symbol" aria-hidden="true">{{ symbol }}</span>
      <input
        :id="id" ref="input" v-model="text" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="18" :style="{ width }"
        :aria-invalid="Boolean(errorMessages.length)" :aria-describedby="message ? `${id}-text` : undefined" />
    </div>
    <p v-if="message" :id="`${id}-text`" class="small" :class="errorMessages.length ? 'text-error strong' : 'muted'" :role="errorMessages.length ? 'alert' : undefined">
      {{ message }}
    </p>
  </div>
</template>

<style scoped>
.amount {
  container-type: inline-size;
  text-align: center;
  cursor: text;
}

.number {
  display: flex;
  justify-content: center;
  align-items: baseline;
  gap: 4px;
  /* A long amount gets smaller letters instead of being cut off. */
  height: 56px;
  font-size: clamp(1rem, calc((100cqi - 16px) / (var(--length) * 0.7)), 3rem);
  line-height: 1.15;
  font-weight: 750;
  font-stretch: 116%;
  font-variant-numeric: tabular-nums;
}

.symbol {
  font-size: 0.62em;
  color: rgb(var(--v-theme-muted));
}

input {
  min-width: 1.35ch;
  max-width: calc(100% - 1em);
  color: inherit;
  font: inherit;
  letter-spacing: -0.02em;
  border: 0;
  border-bottom: 2px solid rgba(var(--v-theme-primary), 0.35);
  border-radius: 0;
  outline: 0;
  background: none;
  caret-color: rgb(var(--v-theme-primary));
}

input:focus {
  border-color: rgb(var(--v-theme-primary));
}

input::placeholder {
  color: rgb(var(--v-theme-muted));
  opacity: 0.55;
}

.wrong input {
  border-color: rgb(var(--v-theme-error));
}
</style>
