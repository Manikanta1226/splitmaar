<script setup lang="ts">
import { mdiAccountAlert } from '@mdi/js'
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { finishGoogle } from '@/api/auth'
import { toMessage } from '@/api/errors'
import EmptyState from '@/components/EmptyState.vue'
import { isNative } from '@/platform/native'
import { queryClient } from '@/queryClient'
import { NEXT_AFTER_GOOGLE, safeNext } from '@/router'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const error = ref('')

// In a browser, the Supabase client exchanges the code in the URL before session.ready settles.
onMounted(async () => {
  const failed = route.query.error_code ?? route.query.error
  if (!failed && isNative) {
    // Android can open the last address again, and a code works once. Then the user is signed in already.
    await finishGoogle(String(route.query.code)).catch(() => undefined)
    await session.ready()
    void queryClient.invalidateQueries({ queryKey: ['google-linked'] })
  }
  if (failed === 'access_denied') {
    error.value = 'Google sign-in was cancelled.'
  } else if (failed) {
    error.value = toMessage({ code: String(failed) })
  } else if (session.isSignedIn) {
    const next = safeNext(localStorage.getItem(NEXT_AFTER_GOOGLE))
    localStorage.removeItem(NEXT_AFTER_GOOGLE)
    await router.replace(next)
  } else {
    error.value = 'Google sign-in did not finish. Please try again.'
  }
})
</script>

<template>
  <div class="page narrow">
    <EmptyState v-if="error" :icon="mdiAccountAlert" title="Google sign-in" :text="error" action-text="Continue" :to="{ path: '/', replace: true }" />
    <div v-else class="d-flex justify-center pt-16"><v-progress-circular indeterminate color="primary" aria-label="Signing in" /></div>
  </div>
</template>
