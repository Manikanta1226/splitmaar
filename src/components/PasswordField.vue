<script setup lang="ts">
import { mdiEye, mdiEyeOff } from '@mdi/js'
import { ref } from 'vue'

const password = defineModel<string>()
defineProps<{ label: string; autocomplete: 'current-password' | 'new-password'; errorMessages?: string | string[] }>()

const visible = ref(false)
</script>

<template>
  <v-text-field
    v-model="password" :label="label" :type="visible ? 'text' : 'password'" :autocomplete="autocomplete"
    :error-messages="errorMessages">
    <template #append-inner>
      <v-btn
        :icon="visible ? mdiEyeOff : mdiEye" variant="text" density="comfortable"
        :aria-label="visible ? 'Hide password' : 'Show password'" @click="visible = !visible" />
    </template>
  </v-text-field>
</template>
