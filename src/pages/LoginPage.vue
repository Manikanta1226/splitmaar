<script setup lang="ts">
import { mdiAndroid } from '@mdi/js'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { z } from 'zod'
import { signIn, signInWithGoogle } from '@/api/auth'
import { toMessage } from '@/api/errors'
import GoogleIcon from '@/components/GoogleIcon.vue'
import PasswordField from '@/components/PasswordField.vue'
import WelcomeFrame from '@/components/WelcomeFrame.vue'
import { formSchema } from '@/formSchema'
import { isNative } from '@/platform/native'
import { apkUrl, isApkOffered } from '@/platform/newVersion'
import { NEXT_AFTER_GOOGLE, safeNext } from '@/router'

const route = useRoute()
const router = useRouter()

const isInvited = computed(() => safeNext(route.query.next).startsWith('/join/'))
const googleLoading = ref(false)
const error = ref('')

const { defineField, handleSubmit, isSubmitting } = useForm({
  validationSchema: formSchema(
    z.object({
      login: z.string({ error: 'Enter your username or email' }).trim().min(1, 'Enter your username or email'),
      password: z.string({ error: 'Enter your password' }).min(1, 'Enter your password'),
    }),
  ),
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [login, loginProps] = defineField('login', fieldOptions)
const [password, passwordProps] = defineField('password', fieldOptions)

const submit = handleSubmit(async (values) => {
  error.value = ''
  try {
    await signIn(values.login, values.password)
    await router.replace(safeNext(route.query.next))
  } catch (cause) {
    error.value = toMessage(cause)
  }
})

async function google() {
  error.value = ''
  googleLoading.value = true
  try {
    // Google returns to a fixed address, so the page to open afterwards is kept here.
    localStorage.setItem(NEXT_AFTER_GOOGLE, safeNext(route.query.next))
    await signInWithGoogle()
    // A browser is on its way to Google now. The Android app stays open behind it, and the user may come back without signing in.
    if (isNative) googleLoading.value = false
  } catch (cause) {
    error.value = toMessage(cause)
    googleLoading.value = false
  }
}
</script>

<template>
  <WelcomeFrame>
    <v-alert v-if="isInvited" type="info" variant="flat" color="accent" class="mb-4" text="You are invited to a group. Sign in or create an account to join it." />
    <section class="card pad">
      <h1 class="mb-4">Sign in</h1>
      <v-alert v-if="error" type="error" class="mb-4" :text="error" />

      <v-btn block size="large" class="google" :loading="googleLoading" @click="google">
        <template #prepend><GoogleIcon /></template>
        Continue with Google
      </v-btn>

      <div class="d-flex align-center my-4">
        <v-divider /><span class="mx-3 small muted">or</span><v-divider />
      </div>

      <form novalidate @submit.prevent="submit">
        <v-text-field
          v-model="login" v-bind="loginProps"
          label="Username or email" autocomplete="username" autocapitalize="none" spellcheck="false" class="mb-2" />
        <PasswordField v-model="password" v-bind="passwordProps" label="Password" autocomplete="current-password" />
        <div class="text-right mb-3">
          <RouterLink class="link" :to="{ path: '/login/email', query: { ...route.query, for: 'reset' } }">Forgot password?</RouterLink>
        </div>
        <v-btn block size="x-large" type="submit" color="primary" variant="flat" :loading="isSubmitting">Sign in</v-btn>
      </form>
    </section>

    <p class="text-center mt-5">
      New here?
      <RouterLink class="link ml-1" :to="{ path: '/login/email', query: route.query }">Create account</RouterLink>
    </p>
    <p v-if="isApkOffered" class="text-center mt-4"><v-btn variant="text" color="primary" :prepend-icon="mdiAndroid" :href="apkUrl">Download Android app</v-btn></p>
    <p class="text-center small mt-4"><RouterLink class="link" to="/privacy">Privacy</RouterLink></p>
  </WelcomeFrame>
</template>

<style scoped>
:root .google {
  background: #fff;
  color: #1f1f1f;
  border: 1px solid #747775;
}
</style>
