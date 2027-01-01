import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { isPageLoadError } from '@/api/errors'
import { useSessionStore } from '@/stores/session'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    /** A form or another single task: no navigation at the bottom of a phone. */
    focus?: boolean
    /** Dark at the top in both themes, for the status bar of a phone. */
    darkTop?: boolean
  }
}

export const router = createRouter({
  history: createWebHistory(),
  // A new screen starts at the top, and going back returns to where the user was.
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
  routes: [
    { path: '/', component: () => import('@/pages/HomePage.vue') },
    { path: '/login', component: () => import('@/pages/LoginPage.vue'), meta: { public: true, darkTop: true } },
    { path: '/login/email', component: () => import('@/pages/EmailCodePage.vue'), meta: { public: true, darkTop: true } },
    { path: '/auth/callback', component: () => import('@/pages/AuthCallbackPage.vue'), meta: { public: true } },
    { path: '/account-setup', component: () => import('@/pages/AccountSetupPage.vue'), meta: { focus: true, darkTop: true } },
    { path: '/add', component: () => import('@/pages/AddPage.vue'), meta: { focus: true } },
    { path: '/friends', component: () => import('@/pages/FriendsPage.vue') },
    { path: '/friends/:friendKey([0-9a-f-]{36})', component: () => import('@/pages/FriendPage.vue'), props: true },
    { path: '/groups', component: () => import('@/pages/GroupsPage.vue') },
    { path: '/groups/import', component: () => import('@/pages/ImportPage.vue'), meta: { focus: true } },
    { path: '/groups/:groupId', component: () => import('@/pages/GroupPage.vue'), props: true },
    { path: '/groups/:groupId/stats', component: () => import('@/pages/GroupStatsPage.vue'), props: true },
    { path: '/groups/:groupId/settings', component: () => import('@/pages/GroupSettingsPage.vue'), props: true },
    { path: '/groups/:groupId/expenses/new', component: () => import('@/pages/ExpenseFormPage.vue'), props: true, meta: { focus: true } },
    { path: '/groups/:groupId/expenses/:expenseId', component: () => import('@/pages/ExpensePage.vue'), props: true },
    { path: '/groups/:groupId/expenses/:expenseId/edit', component: () => import('@/pages/ExpenseFormPage.vue'), props: true, meta: { focus: true } },
    { path: '/join/:code', component: () => import('@/pages/JoinPage.vue'), props: true, meta: { focus: true } },
    { path: '/personal', component: () => import('@/pages/PersonalPage.vue') },
    { path: '/personal/new', component: () => import('@/pages/PersonalExpensePage.vue'), meta: { focus: true } },
    { path: '/personal/:expenseId([0-9a-f-]{36})', component: () => import('@/pages/PersonalExpensePage.vue'), props: true, meta: { focus: true } },
    { path: '/personal/recurring/:ruleId([0-9a-f-]{36})', component: () => import('@/pages/RecurringPage.vue'), props: true, meta: { focus: true } },
    { path: '/insights', component: () => import('@/pages/InsightsPage.vue') },
    { path: '/notifications', component: () => import('@/pages/NotificationsPage.vue') },
    { path: '/profile', component: () => import('@/pages/ProfilePage.vue') },
    { path: '/privacy', component: () => import('@/pages/PrivacyPage.vue'), meta: { public: true } },
    { path: '/:path(.*)*', component: () => import('@/pages/NotFoundPage.vue'), meta: { public: true } },
  ],
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  await session.ready()
  if (!to.meta.public && !session.isSignedIn) {
    return { path: '/login', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
  }
  if (to.path === '/login' && session.isSignedIn) return safeNext(to.query.next)
})

// Loads the page from the server when its file is missing. Not for the first page, where that could repeat forever.
router.onError((error, to, from) => {
  if (from !== START_LOCATION && isPageLoadError(error)) window.location.assign(to.fullPath)
})

// The direction for the short movement of a new screen, see styles.css.
const MAIN = ['/', '/groups', '/friends', '/personal', '/insights']
let position = 0
router.afterEach((to, from) => {
  const next = Number(window.history.state?.position ?? 0)
  const isSwitch = next === position || (MAIN.includes(to.path) && MAIN.includes(from.path))
  document.documentElement.dataset.motion = isSwitch ? 'fade' : next > position ? 'forward' : 'back'
  position = next
})

/** Reads the code of the other screens while nothing else happens, so that each one opens at once. */
export async function loadPagesAhead(): Promise<void> {
  // Not while the first screen loads: on a slow phone it would have to wait for all the others.
  await router.isReady()
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run))
  idle(() => {
    for (const { components } of router.getRoutes()) {
      const page = components?.default
      // Without a connection it simply loads when it is needed.
      if (typeof page === 'function') (page as () => Promise<unknown>)().catch(() => undefined)
    }
  })
}

/** localStorage key: where to go when Google sends the user back. Android may have closed the app in between. */
export const NEXT_AFTER_GOOGLE = 'next-after-google'

/** Accepts only a path inside this app, so a crafted link cannot send people to another site. */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/'
}
