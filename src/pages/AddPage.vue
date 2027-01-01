<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import AddExpensePanel from '@/components/AddExpensePanel.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import { takeSharedPhoto } from '@/platform/sharedPhoto'

// Opened by the shortcut on the home screen of a phone, and by "Share" in another app.
const route = useRoute()
const shared = shallowRef<{ key: string; text: string; photo?: Blob }>()
// The Android app can be given something else while this page is still open.
watch(() => route.fullPath, async (key) => {
  if (route.path !== '/add') return
  const text = typeof route.query.text === 'string' ? route.query.text.slice(0, 2000) : ''
  const photo = route.query.photo ? await takeSharedPhoto().catch(() => undefined) : undefined
  shared.value = { key, text, photo }
}, { immediate: true })
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Add an expense" parent="/" />
    <div v-if="shared" class="card pad"><AddExpensePanel :key="shared.key" :text="shared.text" :photo="shared.photo" /></div>
    <PageLoading v-else editing />
  </div>
</template>
