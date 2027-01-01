<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { z } from 'zod'
import { changePassword } from '@/api/auth'
import { toMessage } from '@/api/errors'
import { updateProfile } from '@/api/profile'
import LoadError from '@/components/LoadError.vue'
import PageLoading from '@/components/PageLoading.vue'
import PasswordField from '@/components/PasswordField.vue'
import WelcomeFrame from '@/components/WelcomeFrame.vue'
import { useProfile } from '@/composables/useProfile'
import { isValidUsername, normaliseUsername } from '@/domain/account'
import { formSchema } from '@/formSchema'
import { safeNext } from '@/router'
import { useSessionStore } from '@/stores/session'

// Shown after an emailed code: to finish a new account, or to choose a new password.
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const queryClient = useQueryClient()
const { profileKey, profile, profileQuery: { error: loadError, isPending, refetch } } = useProfile()
/** Only an account without a username needs the other details. */
const isNew = computed(() => profile.value?.username === null)
const error = ref('')

const { defineField, handleSubmit, isSubmitting, setFieldError, setFieldValue } = useForm({
  validationSchema: formSchema(
    z.object({
      displayName: z.string().trim().min(1, 'Enter your name').max(50, 'Use at most 50 characters'),
      username: z
        .string()
        .transform(normaliseUsername)
        .refine(isValidUsername, 'Use 3 to 20 letters, numbers or underscores'),
      password: z.string().min(8, 'Use at least 8 characters').max(72, 'Use at most 72 characters'),
    }),
  ),
  initialValues: { displayName: '', username: '', password: '' },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [displayName, displayNameProps] = defineField('displayName', fieldOptions)
const [username, usernameProps] = defineField('username', fieldOptions)
const [password, passwordProps] = defineField('password', fieldOptions)

watch(
  profile,
  (value, previous) => {
    // Only the first time it loads, so a refresh does not overwrite what is being typed.
    if (!value || previous) return
    // "New user" is what the database uses until a name is chosen.
    setFieldValue('displayName', value.display_name === 'New user' ? '' : value.display_name, false)
    setFieldValue('username', value.username ?? '', false)
  },
  { immediate: true },
)

const submit = handleSubmit(async (values) => {
  error.value = ''
  try {
    if (isNew.value) {
      const updated = await updateProfile(session.userId!, { display_name: values.displayName, username: values.username })
      // The password still has to be saved, so the form keeps its fields until then.
      await changePassword(values.password)
      queryClient.setQueryData(profileKey.value, updated)
    } else {
      await changePassword(values.password)
    }
    await router.replace(safeNext(route.query.next))
  } catch (cause) {
    if ((cause as { code?: string }).code === '23505') setFieldError('username', 'That username is taken. Try another one.')
    else error.value = toMessage(cause)
  }
})
</script>

<template>
  <WelcomeFrame>
    <PageLoading v-if="isPending" :rows="3" />
    <LoadError v-else-if="!profile" class="card" title="Your account did not load" :error="loadError" @retry="refetch()" />
    <form v-else novalidate class="card pad" @submit.prevent="submit">
      <h1 class="mb-4">{{ isNew ? 'Finish your account' : 'Choose a new password' }}</h1>
      <v-alert v-if="error" type="error" class="mb-4" :text="error" />
      <template v-if="isNew">
        <v-text-field v-model="displayName" v-bind="displayNameProps" label="Your name" autocomplete="name" class="mb-2" />
        <v-text-field
          v-model="username" v-bind="usernameProps" label="Username" hint="You can sign in with this" persistent-hint
          autocomplete="username" autocapitalize="none" spellcheck="false" class="mb-2" />
      </template>
      <PasswordField v-model="password" v-bind="passwordProps" :label="isNew ? 'Password' : 'New password'" autocomplete="new-password" class="mb-2" />
      <v-btn block size="x-large" type="submit" color="primary" variant="flat" :loading="isSubmitting">Save and continue</v-btn>
    </form>
  </WelcomeFrame>
</template>
