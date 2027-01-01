<script setup lang="ts">
import { mdiCamera, mdiCheckCircle, mdiLock, mdiLogout, mdiThemeLightDark, mdiWeatherNight, mdiWhiteBalanceSunny } from '@mdi/js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useTheme } from 'vuetify'
import { z } from 'zod'
import { isGoogleLinked, linkGoogle, signOut } from '@/api/auth'
import { toMessage } from '@/api/errors'
import { removeAvatar, replaceAvatar, updateProfile, type CurrencyCode, type Profile } from '@/api/profile'
import ChangePasswordDialog from '@/components/ChangePasswordDialog.vue'
import ChoiceChips from '@/components/ChoiceChips.vue'
import DeleteAccountDialog from '@/components/DeleteAccountDialog.vue'
import GoogleIcon from '@/components/GoogleIcon.vue'
import InstallCard from '@/components/InstallCard.vue'
import LoadError from '@/components/LoadError.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageLoading from '@/components/PageLoading.vue'
import PhotoPicker from '@/components/PhotoPicker.vue'
import { useProfile } from '@/composables/useProfile'
import { isValidUpiId } from '@/domain/account'
import { formSchema } from '@/formSchema'
import { CURRENCIES } from '@/labels'
import { NEXT_AFTER_GOOGLE } from '@/router'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { savedTheme, saveTheme, type ThemeChoice } from '@/theme'

const session = useSessionStore()
const ui = useUiStore()
const queryClient = useQueryClient()
const theme = useTheme()
const { profileKey, profileQuery, profile } = useProfile()

const googleQuery = useQuery({
  queryKey: computed(() => ['google-linked', session.userId]),
  queryFn: isGoogleLinked,
  enabled: () => session.isSignedIn,
})

const error = ref('')
const passwordOpen = ref(false)
const deleteOpen = ref(false)

// Details ------------------------------------------------------------------

const { defineField, handleSubmit, resetForm, meta } = useForm({
  validationSchema: formSchema(
    z.object({
      displayName: z.string().trim().min(1, 'Enter your name').max(50, 'Use at most 50 characters'),
      currency: z.enum(CURRENCIES),
      upiId: z
        .string()
        .trim()
        .refine((value) => value === '' || isValidUpiId(value), 'This does not look like a UPI ID, for example name@bank'),
    }),
  ),
  initialValues: { displayName: '', currency: 'INR' as CurrencyCode, upiId: '' },
})
const fieldOptions = { props: (state: { errors: string[] }) => ({ 'error-messages': state.errors }), validateOnModelUpdate: false }
const [displayName, displayNameProps] = defineField('displayName', fieldOptions)
const [currency, currencyProps] = defineField('currency', fieldOptions)
const [upiId, upiIdProps] = defineField('upiId', fieldOptions)

function fillForm(value: Profile) {
  resetForm({ values: { displayName: value.display_name, currency: value.default_currency, upiId: value.upi_id ?? '' } })
}
// A background refresh must not overwrite what the user is typing.
watch(profile, (value) => value && !meta.value.dirty && fillForm(value), { immediate: true })

function saved(updated: Profile, message: string) {
  queryClient.setQueryData(profileKey.value, updated)
  ui.showToast(message)
}
const onError = (cause: unknown) => (error.value = toMessage(cause))
const onMutate = () => (error.value = '')

const saveDetails = useMutation({
  mutationFn: (values: { displayName: string; currency: Profile['default_currency']; upiId: string }) =>
    updateProfile(session.userId!, {
      display_name: values.displayName,
      default_currency: values.currency,
      upi_id: values.upiId || null,
    }),
  onMutate,
  onSuccess: (updated) => {
    fillForm(updated)
    saved(updated, 'Profile saved')
  },
  onError,
})
const submit = handleSubmit((values) => saveDetails.mutate(values))

// Picture ------------------------------------------------------------------

const photoPicker = useTemplateRef('photoPicker')
const changePicture = useMutation({
  mutationFn: (file: Blob | null) => (file ? replaceAvatar(profile.value!, file) : removeAvatar(profile.value!)),
  onMutate,
  onSuccess: (updated) => saved(updated, 'Picture updated'),
  onError,
})

// Account ------------------------------------------------------------------

const link = useMutation({
  mutationFn: () => {
    localStorage.setItem(NEXT_AFTER_GOOGLE, '/profile')
    return linkGoogle()
  },
  onMutate,
  onError,
})
const leave = useMutation({ mutationFn: signOut, onMutate, onError })

const THEMES = [
  { value: 'system' as const, title: 'System', icon: mdiThemeLightDark },
  { value: 'light' as const, title: 'Light', icon: mdiWhiteBalanceSunny },
  { value: 'dark' as const, title: 'Dark', icon: mdiWeatherNight },
]
const themeChoice = ref<ThemeChoice>(savedTheme())
watch(themeChoice, (choice) => {
  saveTheme(choice)
  theme.change(choice)
})
</script>

<template>
  <div class="page">
    <PageHeader title="Profile" parent="/" />
    <PageLoading v-if="profileQuery.isPending.value" />
    <LoadError v-else-if="!profile" title="Your profile did not load" :error="profileQuery.error.value" @retry="profileQuery.refetch()" />

    <template v-else>
      <v-alert v-if="error" type="error" class="mb-4" closable :text="error" @click:close="error = ''" />
      <div class="columns">
        <section class="card pad">
          <div class="who">
            <MemberAvatar :name="profile.display_name" :avatar="profile.avatar" :size="88" />
            <div class="names">
              <div class="heading-1">{{ profile.display_name }}</div>
              <div v-if="profile.username" class="muted">@{{ profile.username }}</div>
              <RouterLink v-else to="/account-setup" class="link">Choose a username</RouterLink>
            </div>
          </div>
          <div class="actions mb-6">
            <v-btn variant="tonal" color="primary" :prepend-icon="mdiCamera" :loading="changePicture.isPending.value" @click="photoPicker?.open()">Change picture</v-btn>
            <v-btn v-if="profile.avatar" variant="text" :disabled="changePicture.isPending.value" @click="changePicture.mutate(null)">Remove</v-btn>
            <PhotoPicker ref="photoPicker" label="Choose a picture" @chosen="changePicture.mutate" />
          </div>

          <form novalidate @submit.prevent="submit">
            <v-text-field v-model="displayName" v-bind="displayNameProps" label="Name" autocomplete="name" class="mb-2" />
            <v-select v-model="currency" v-bind="currencyProps" :items="CURRENCIES" label="Default currency" class="mb-2" />
            <v-text-field
              v-model="upiId" v-bind="upiIdProps" label="UPI ID (optional)" placeholder="name@bank"
              hint="Only people who share a group with you can see it" persistent-hint
              autocapitalize="none" spellcheck="false" class="mb-4" />
            <v-btn type="submit" color="primary" variant="flat" size="large" block :disabled="!meta.dirty" :loading="saveDetails.isPending.value">Save</v-btn>
          </form>
        </section>

        <div class="stack">
          <InstallCard />

          <section class="card pad">
            <h2 class="mb-3">Appearance</h2>
            <ChoiceChips v-model="themeChoice" label="Appearance" :items="THEMES" tiles />
          </section>

          <section class="card pad">
            <h2>Sign-in</h2>
            <p class="email muted mb-3">{{ session.user?.email }}</p>
            <div v-if="googleQuery.data.value" class="d-flex align-center ga-2 mb-4"><v-icon :icon="mdiCheckCircle" color="success" /> Google is linked</div>
            <div class="stack buttons">
              <v-btn v-if="googleQuery.data.value === false" variant="tonal" color="primary" block size="large" :loading="link.isPending.value" @click="link.mutate()">
                <template #prepend><GoogleIcon /></template>
                Link Google
              </v-btn>
              <v-btn variant="tonal" color="primary" block size="large" :prepend-icon="mdiLock" @click="passwordOpen = true">Change password</v-btn>
              <v-btn variant="tonal" color="primary" block size="large" :prepend-icon="mdiLogout" :loading="leave.isPending.value" @click="leave.mutate()">Sign out</v-btn>
            </div>
          </section>

          <div class="d-flex flex-wrap justify-space-between">
            <v-btn color="error" variant="text" @click="deleteOpen = true">Delete account</v-btn>
            <v-btn color="primary" variant="text" to="/privacy">Privacy</v-btn>
          </div>
        </div>
      </div>

      <ChangePasswordDialog v-model="passwordOpen" @changed="ui.showToast('Password changed')" />
      <DeleteAccountDialog v-model="deleteOpen" :user-id="profile.id" />
    </template>
  </div>
</template>

<style scoped>
.who {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-bottom: 16px;
}

.names {
  min-width: 0;
  overflow-wrap: anywhere;
}

.email {
  overflow-wrap: anywhere;
}

.buttons {
  gap: 10px;
}
</style>
