<script setup lang="ts">
import { mdiCamera, mdiImageMultiple } from '@mdi/js'
import { ref, useTemplateRef } from 'vue'
import { isNative } from '@/platform/native'
import AppSheet from './AppSheet.vue'

// Lets the user choose a photo. A browser offers the camera by itself. In the Android app
// each place needs its own field, so the app asks first.
defineProps<{ label: string }>()
const emit = defineEmits<{ chosen: [photo: File] }>()

const gallery = useTemplateRef<HTMLInputElement>('gallery')
const camera = useTemplateRef<HTMLInputElement>('camera')
const isAsking = ref(false)

function open(place: HTMLInputElement | null) {
  isAsking.value = false
  place?.click()
}
function onChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const photo = input.files?.[0]
  input.value = '' // lets the same photo be chosen again
  if (photo) emit('chosen', photo)
}
defineExpose({ open: () => (isNative ? (isAsking.value = true) : open(gallery.value)) })
</script>

<template>
  <input ref="gallery" type="file" accept="image/*" hidden :aria-label="label" @change="onChosen" />
  <template v-if="isNative">
    <input ref="camera" type="file" accept="image/*" capture="environment" hidden :aria-label="`${label}, with the camera`" @change="onChosen" />
    <AppSheet v-model="isAsking" :title="label">
      <div class="stack">
        <v-btn color="primary" variant="flat" size="x-large" block :prepend-icon="mdiCamera" @click="open(camera)">Take a photo</v-btn>
        <v-btn color="primary" variant="tonal" size="x-large" block :prepend-icon="mdiImageMultiple" @click="open(gallery)">Choose from your photos</v-btn>
      </div>
    </AppSheet>
  </template>
</template>
