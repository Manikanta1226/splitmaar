<script setup lang="ts">
import {
  mdiAccountGroup, mdiAccountGroupOutline, mdiAccountHeart, mdiAccountHeartOutline, mdiBell, mdiBellOutline, mdiChartDonut, mdiHomeVariant, mdiHomeVariantOutline, mdiKeyboardOutline, mdiPlus,
  mdiWallet, mdiWalletOutline,
} from '@mdi/js'
import { storeToRefs } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay, useTheme } from 'vuetify'
import AddExpenseDialog from '@/components/AddExpenseDialog.vue'
import AppLogo from '@/components/AppLogo.vue'
import AppVersionNotice from '@/components/AppVersionNotice.vue'
import ConfettiBurst from '@/components/ConfettiBurst.vue'
import ConnectionBanner from '@/components/ConnectionBanner.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import ShortcutsDialog from '@/components/ShortcutsDialog.vue'
import UpdateNotice from '@/components/UpdateNotice.vue'
import { useAddExpense } from '@/composables/useAddExpense'
import { useDueExpenses } from '@/composables/useDueExpenses'
import { useGroups } from '@/composables/useGroups'
import { useProfile } from '@/composables/useProfile'
import { useShortcuts } from '@/composables/useShortcuts'
import { isOffline, isServerDown } from '@/connection'
import { showBadge } from '@/platform/badge'
import { isNative } from '@/platform/native'
import { setBarColors } from '@/platform/statusBar'
import { loadPagesAhead } from '@/router'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { PAGE_COLORS } from '@/theme'

const session = useSessionStore()
const ui = useUiStore()
const { toast, confetti, isAddOpen } = storeToRefs(ui)
const route = useRoute()
const router = useRouter()
const { mobile } = useDisplay()
const { profile } = useProfile()
const { groupsQuery, unreadCount } = useGroups()
const add = useAddExpense()

const pages = [
  { title: 'Home', icon: mdiHomeVariantOutline, activeIcon: mdiHomeVariant, to: '/' },
  { title: 'Groups', icon: mdiAccountGroupOutline, activeIcon: mdiAccountGroup, to: '/groups' },
  { title: 'Friends', icon: mdiAccountHeartOutline, activeIcon: mdiAccountHeart, to: '/friends', wideOnly: true },
  { title: 'Personal', icon: mdiWalletOutline, activeIcon: mdiWallet, to: '/personal' },
  { title: 'Insights', icon: mdiChartDonut, activeIcon: mdiChartDonut, to: '/insights' },
]
/** On a phone, friends are a part of "Groups". */
const barPages = pages.filter((page) => !page.wideOnly)
// A group and its expenses still belong to "Groups".
const isIn = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
const isCurrent = (to: string) => isIn(to) || (mobile.value && to === '/groups' && isIn('/friends'))

// A form has the whole screen of a phone for itself.
const hasBar = computed(() => session.isSignedIn && mobile.value && !route.meta.focus && !route.meta.public)
watch(hasBar, (shown) => document.documentElement.style.setProperty('--bar', shown ? 'calc(68px + var(--safe-bottom))' : '0px'), { immediate: true })

// The bar of the browser or the phone gets the colour of the page, also when the theme was chosen in the app.
const theme = useTheme()
watch(theme.current, ({ dark }) => {
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', dark ? PAGE_COLORS.dark : PAGE_COLORS.light)
}, { immediate: true })
// The notice about the connection has the colours of the other theme.
const isTopDark = computed(() => route.meta.darkTop || theme.current.value.dark !== (session.isSignedIn && (isOffline.value || isServerDown.value)))
watch([isTopDark, () => theme.current.value.dark], ([top, bottom]) => setBarColors(top, bottom), { immediate: true })

useDueExpenses()
watch(unreadCount, showBadge, { immediate: true })
watch(() => session.isSignedIn, (signedIn) => { if (signedIn) void loadPagesAhead().catch(() => undefined) }, { immediate: true })

const shortcutsOpen = ref(false)
useShortcuts(() => (shortcutsOpen.value = true))

// What friends do shows up as a number on the bell. Only while someone is looking, to go easy on the free plan.
const MINUTE = 60_000
setInterval(() => { if (session.isSignedIn && document.visibilityState === 'visible') void groupsQuery.refetch() }, MINUTE)

// Covers signing out here, in another tab, or when a session ends.
watch(
  () => session.isSignedIn,
  (signedIn, wasSignedIn) => {
    if (wasSignedIn && !signedIn) router.replace('/login')
  },
)
watch(() => route.path, () => (isAddOpen.value = false))

// The text stays while the message fades out.
const shownToast = shallowRef(toast.value)
const toastNumber = ref(0)
watch(toast, (value) => {
  if (!value) return
  shownToast.value = value
  toastNumber.value++
})
function runToast() {
  const action = toast.value?.action
  toast.value = undefined
  void action?.run()
}
</script>

<template>
  <v-app>
    <v-navigation-drawer v-if="session.isSignedIn && !mobile" permanent width="256" class="side">
      <RouterLink to="/" class="side-logo" aria-label="Splitmaar, home"><AppLogo /></RouterLink>
      <v-btn color="accent" size="large" block :prepend-icon="mdiPlus" class="mb-5" @click="add">Add expense</v-btn>
      <nav aria-label="Main" class="side-links">
        <RouterLink v-for="page in pages" :key="page.to" :to="page.to" class="side-link" :class="{ current: isCurrent(page.to) }" :aria-current="isCurrent(page.to) ? 'page' : undefined">
          <v-icon :icon="isCurrent(page.to) ? page.activeIcon : page.icon" /> {{ page.title }}
        </RouterLink>
        <RouterLink
          to="/notifications" class="side-link" :class="{ current: isCurrent('/notifications') }" :aria-current="isCurrent('/notifications') ? 'page' : undefined"
          :aria-label="unreadCount > 0 ? `Notifications, ${unreadCount} new` : 'Notifications'">
          <v-icon :icon="isCurrent('/notifications') ? mdiBell : mdiBellOutline" /> Notifications
          <span v-if="unreadCount > 0" class="unread ml-auto" aria-hidden="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
        </RouterLink>
      </nav>
      <template #append>
        <button type="button" class="side-link side-help" @click="shortcutsOpen = true"><v-icon :icon="mdiKeyboardOutline" size="20" /> Keyboard shortcuts</button>
        <RouterLink to="/profile" class="side-link side-profile" :class="{ current: isCurrent('/profile') }">
          <span class="d-sr-only">Profile:</span>
          <MemberAvatar :name="profile?.display_name ?? ' '" :avatar="profile?.avatar" :size="36" />
          <span class="side-name">{{ profile?.display_name }}</span>
        </RouterLink>
      </template>
    </v-navigation-drawer>

    <!-- What scrolls away must not run under the clock of the phone. -->
    <div v-if="!route.meta.darkTop" class="under-clock" />
    <v-main class="main">
      <ConnectionBanner v-if="session.isSignedIn" />
      <router-view />
    </v-main>

    <nav v-if="hasBar" class="bar" aria-label="Main">
      <template v-for="(page, index) in barPages" :key="page.to">
        <button v-if="index === 2" type="button" class="add press" aria-label="Add expense" @click="add"><v-icon :icon="mdiPlus" size="30" /></button>
        <RouterLink :to="page.to" class="bar-link" :class="{ current: isCurrent(page.to) }" :aria-current="isCurrent(page.to) ? 'page' : undefined">
          <span class="bar-icon"><v-icon :icon="isCurrent(page.to) ? page.activeIcon : page.icon" size="24" /></span>
          {{ page.title }}
        </RouterLink>
      </template>
    </nav>

    <ConfettiBurst v-if="confetti > 0" :key="`confetti ${confetti}`" />
    <ShortcutsDialog v-model="shortcutsOpen" />
    <AddExpenseDialog v-if="session.isSignedIn" v-model="isAddOpen" />
    <!-- A new message starts its own time. -->
    <v-snackbar
      :key="`toast ${toastNumber}`" :model-value="toast !== undefined" :timeout="toast?.action ? 8000 : 3500" :close-on-back="false" @update:model-value="toast = undefined">
      {{ shownToast?.text }}
      <template v-if="shownToast?.action" #actions><v-btn variant="tonal" @click="runToast">{{ shownToast.action.text }}</v-btn></template>
    </v-snackbar>
    <AppVersionNotice v-if="isNative" />
    <UpdateNotice v-else />
  </v-app>
</template>

<style scoped>
:root .main {
  padding-bottom: var(--bar);
  /* A screen that comes from the side must not make the page wider. */
  overflow-x: clip;
}

/* Phone */

.under-clock {
  position: fixed;
  inset: 0 0 auto;
  z-index: 3;
  height: var(--safe-top);
  background: rgb(var(--v-theme-background));
}

.bar {
  position: fixed;
  inset: auto 0 0;
  z-index: 1000;
  display: grid;
  grid-template-columns: 1fr 1fr 72px 1fr 1fr;
  align-items: center;
  height: var(--bar);
  padding-bottom: var(--safe-bottom);
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 -1px 0 var(--line), 0 -10px 30px -18px rgba(21, 26, 59, 0.35);
}

.bar-link {
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 0;
  color: rgb(var(--v-theme-muted));
  font-size: 0.8125rem;
  line-height: 1.2;
  font-weight: 600;
  text-decoration: none;
}

.bar-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 30px;
  border-radius: 999px;
  transition: background-color 0.2s ease;
}

.bar-link.current {
  color: rgb(var(--v-theme-primary));
}

.current .bar-icon {
  background: rgba(var(--v-theme-primary), 0.14);
}

.add {
  justify-self: center;
  width: 58px;
  height: 58px;
  margin-top: -26px;
  border-radius: 50%;
  background: rgb(var(--v-theme-accent));
  color: rgb(var(--v-theme-on-accent));
  box-shadow: 0 0 0 5px rgb(var(--v-theme-background)), 0 12px 20px -6px rgba(180, 110, 0, 0.55);
}

/* Computer */

:root .side {
  border: 0;
  box-shadow: 1px 0 0 var(--line);
}

.side :deep(.v-navigation-drawer__content) {
  padding: 24px 16px;
}

.side :deep(.v-navigation-drawer__append) {
  padding: 12px 16px 16px;
}

.side-logo {
  display: inline-flex;
  margin: 0 8px 24px;
  color: inherit;
  text-decoration: none;
}

.side-links {
  display: grid;
  gap: 4px;
}

.side-link {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 48px;
  padding: 0 16px;
  border-radius: 999px;
  color: rgb(var(--v-theme-muted));
  font-weight: 600;
  text-decoration: none;
  transition: background-color 0.15s ease;
}

.side-link:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.side-link.current {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.side-help {
  width: 100%;
  min-height: 40px;
  padding-inline: 18px;
  font-size: 0.875rem;
}

.side-profile {
  min-height: 56px;
  padding-inline: 10px;
}

.side-name {
  min-width: 0;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
