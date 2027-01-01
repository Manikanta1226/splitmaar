<script setup lang="ts">
import { mdiArrowLeft } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { z } from 'zod'
import { sendCode, verifyCode, type CodePurpose } from '@/api/auth'
import { toMessage } from '@/api/errors'
import WelcomeFrame from '@/components/WelcomeFrame.vue'

const SENT_TO = 'code-sent-to'

const route = useRoute()
const router = useRouter()

const purpose = computed<CodePurpose>(() => (route.query.for === 'reset' ? 'reset' : 'create'))
const title = computed(() => (purpose.value === 'reset' ? 'Reset your password' : 'Create your account'))

// Phones often reload the page while the user is in their mail app, so the address is remembered.
const sentTo = ref(sessionStorage.getItem(SENT_TO) ?? '')
const email = ref(sentTo.value)
const code = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')

async function run(action: () => Promise<void>) {
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = toMessage(cause)
  } finally {
    busy.value = false
  }
}

function send() {
  const address = z.email().safeParse(email.value.trim().toLowerCase())
  if (!address.success) {
    error.value = 'Enter your email address, for example name@gmail.com.'
    return
  }
  return run(async () => {
    await sendCode(purpose.value, address.data)
    if (sentTo.value) notice.value = 'We sent a new code. Older codes no longer work.'
    sentTo.value = address.data
    sessionStorage.setItem(SENT_TO, address.data)
  })
}

function verify() {
  const digits = code.value.replace(/\s/g, '')
  if (!/^\d{6,10}$/.test(digits)) {
    error.value = 'Enter the code from the email. It has only numbers.'
    return
  }
  return run(async () => {
    await verifyCode(purpose.value, sentTo.value, digits)
    sessionStorage.removeItem(SENT_TO)
    await router.replace({ path: '/account-setup', query: route.query.next ? { next: route.query.next } : {} })
  })
}

function changeEmail() {
  sessionStorage.removeItem(SENT_TO)
  sentTo.value = ''
  code.value = ''
  error.value = ''
  notice.value = ''
}
</script>

<template>
  <WelcomeFrame>
    <section class="card pad">
      <RouterLink class="link mb-2" :to="{ path: '/login', query: route.query.next ? { next: route.query.next } : {} }">
        <v-icon :icon="mdiArrowLeft" size="20" class="mr-2" />Sign in
      </RouterLink>
      <h1 class="mb-3">{{ title }}</h1>
      <v-alert v-if="error" type="error" class="mb-4" :text="error" />
      <v-alert v-if="notice" type="success" class="mb-4" :text="notice" />

      <form v-if="!sentTo" novalidate @submit.prevent="send">
        <p class="mb-4">We will email you a code to check that the address is yours.</p>
        <v-text-field v-model="email" label="Email" type="email" autocomplete="email" autofocus class="mb-2" />
        <v-btn block size="x-large" type="submit" color="primary" variant="flat" :loading="busy">Send code</v-btn>
      </form>

      <form v-else novalidate @submit.prevent="verify">
        <p class="mb-4">
          <template v-if="purpose === 'reset'">If <strong>{{ sentTo }}</strong> has an account, we sent a code to it.</template>
          <template v-else>We sent a code to <strong>{{ sentTo }}</strong>.</template>
          Check the spam folder too.
        </p>
        <v-text-field v-model="code" label="Code" inputmode="numeric" autocomplete="one-time-code" autofocus class="mb-2" />
        <v-btn block size="x-large" type="submit" color="primary" variant="flat" :loading="busy">Continue</v-btn>
        <div class="d-flex flex-wrap justify-space-between mt-3">
          <v-btn variant="text" color="primary" :disabled="busy" @click="changeEmail">Change email</v-btn>
          <v-btn variant="text" color="primary" :disabled="busy" @click="send">Send a new code</v-btn>
        </div>
      </form>
    </section>
    <p class="text-center small mt-4"><RouterLink class="link" to="/privacy">Privacy</RouterLink></p>
  </WelcomeFrame>
</template>

<style scoped>
section {
  overflow-wrap: anywhere;
}
</style>
