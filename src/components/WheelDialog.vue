<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { vibrate } from '@/platform/haptics'
import AppSheet from './AppSheet.vue'

// Picks one person at random. The person is chosen first, and then the wheel turns to them.
const open = defineModel<boolean>({ required: true })
const props = defineProps<{ people: { id: string; name: string }[] }>()

/** White text on each of these passes WCAG AA. */
const COLORS = ['#2B3BD1', '#B45309', '#0E7490', '#BE185D', '#047857', '#6D28D9', '#C2410C', '#1D4ED8']
const step = computed(() => 360 / props.people.length)
const slices = computed(() =>
  props.people.map((person, index) => {
    // The last one must not have the colour of the first, which is next to it.
    const color = COLORS[index === props.people.length - 1 && index % COLORS.length === 0 && index > 0 ? 1 : index % COLORS.length]!
    const [from, to] = [index * step.value, (index + 1) * step.value].map((degrees) => (degrees - 90) * (Math.PI / 180)) as [number, number]
    const point = (angle: number) => `${100 + 96 * Math.cos(angle)} ${100 + 96 * Math.sin(angle)}`
    const path = props.people.length === 1 ? 'M100 4a96 96 0 1 0 0.01 0z' : `M100 100L${point(from)}A96 96 0 ${step.value > 180 ? 1 : 0} 1 ${point(to)}z`
    const letters = [...person.name]
    return { ...person, color, path, middle: (index + 0.5) * step.value, label: letters.length > 11 ? `${letters.slice(0, 10).join('')}…` : person.name }
  }),
)

const angle = ref(0)
const isTurning = ref(false)
const winner = ref<string>()
const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function spin() {
  const [random] = crypto.getRandomValues(new Uint32Array(1)) as unknown as [number]
  const slice = slices.value[random % slices.value.length]!
  winner.value = undefined
  isTurning.value = true
  // Five whole turns, and then until the middle of the slice is at the top.
  const turns = Math.ceil(angle.value / 360) + 5
  angle.value = turns * 360 - slice.middle
  setTimeout(() => {
    isTurning.value = false
    winner.value = slice.name
    vibrate()
  }, isStill ? 0 : 3600)
}
watch(open, (isOpen) => { if (isOpen) winner.value = undefined })
</script>

<template>
  <AppSheet v-model="open" title="Who pays?">
    <div class="wheel" aria-hidden="true">
      <svg class="pointer" viewBox="0 0 24 24"><path d="M3 2h18L12 22z" /></svg>
      <svg viewBox="0 0 200 200" class="disc" :style="{ transform: `rotate(${angle}deg)` }">
        <g v-for="slice in slices" :key="slice.id">
          <path :d="slice.path" :fill="slice.color" />
          <text x="100" y="24" :transform="`rotate(${slice.middle} 100 100)`" :style="{ fontSize: `${Math.min(13, 6 + step / 8)}px` }">{{ slice.label }}</text>
        </g>
        <circle cx="100" cy="100" r="16" fill="#fff" />
      </svg>
    </div>
    <p role="status" class="result heading-1">{{ winner ? (winner === 'You' ? 'You pay!' : `${winner} pays!`) : '' }}</p>
    <template #actions>
      <v-btn variant="text" @click="open = false">Close</v-btn>
      <v-btn color="primary" variant="flat" :disabled="isTurning" @click="spin">{{ winner ? 'Spin again' : 'Spin' }}</v-btn>
    </template>
  </AppSheet>
</template>

<style scoped>
.wheel {
  position: relative;
  max-width: 280px;
  margin: 8px auto 0;
}

.disc {
  display: block;
  width: 100%;
  transition: transform 3.5s cubic-bezier(0.15, 0.7, 0.15, 1);
}

.disc path {
  stroke: rgb(var(--v-theme-surface));
  stroke-width: 1.5;
}

.disc text {
  fill: #fff;
  font-weight: 700;
  text-anchor: middle;
}

.pointer {
  position: absolute;
  z-index: 1;
  top: -10px;
  left: 50%;
  width: 26px;
  margin-left: -13px;
  fill: rgb(var(--v-theme-accent));
  stroke: rgb(var(--v-theme-surface));
  stroke-width: 2;
}

.result {
  min-height: 2.4em;
  padding-top: 12px;
  text-align: center;
}
</style>
