import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'
import { randomBytes, randomUUID } from 'node:crypto'
import { loadEnvFile } from 'node:process'

export const PASSWORD = 'correct-horse-9'
if (!process.env.VITE_SUPABASE_URL) loadEnvFile('.env.local')
export const url = process.env.VITE_SUPABASE_URL!
export const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const MAILBOX = 'http://127.0.0.1:54324/api/v1'

export const newUsername = () => `t_${randomBytes(6).toString('hex')}`
export const emailFor = (username: string) => `${username}@gmail.com`

/** Waits for the given number of emails to an address and returns the newest code. */
export async function readCode(request: APIRequestContext, email: string, emailCount = 1): Promise<string> {
  let newest = ''
  await expect
    .poll(async () => {
      const { messages } = await (await request.get(`${MAILBOX}/search`, { params: { query: `to:"${email}"` } })).json()
      newest = messages[0]?.ID ?? ''
      return messages.length
    })
    .toBe(emailCount)
  const { Text } = await (await request.get(`${MAILBOX}/message/${newest}`)).json()
  return /\b\d{8}\b/.exec(Text)![0]
}

export async function requestCode(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible()
}

export async function enterCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Code', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
}

export async function finishAccount(page: Page, username: string, name: string): Promise<void> {
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Username', { exact: true }).fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Save and continue' }).click()
}

export const saveButton = (page: Page) => page.getByRole('button', { name: /^Save( changes)?$/ })

/** Home greets the user by first name. */
export const homeHeading = (page: Page) => page.getByRole('heading', { name: /^Hi, / })

export async function createAccount(page: Page, username: string, name: string): Promise<void> {
  await page.goto('/login/email')
  await requestCode(page, emailFor(username))
  await enterCode(page, await readCode(page.request, emailFor(username)))
  await finishAccount(page, username, name)
  await expect(homeHeading(page)).toBeVisible()
}

export async function openProfile(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Profile' }).click()
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
}

/** Call right after signing in. Leaving the last sign-in screen too early would cancel it. */
export async function expectSignedInAs(page: Page, username: string): Promise<void> {
  await expect(homeHeading(page)).toBeVisible()
  await openProfile(page)
  await expect(page.getByText(`@${username}`)).toBeVisible()
}

/** Picks an option from a Vuetify select by its label. */
export async function choose(page: Page, label: string, option: string, index = 0): Promise<void> {
  // The input itself is covered by the text of the chosen option, so click the whole field.
  const select = page.locator('.v-select', { has: page.getByRole('combobox', { name: label }) }).nth(index)
  const item = page.getByRole('option', { name: option, exact: true })
  // On a busy computer the menu can still be moving. Then a click misses the option, or closes the menu.
  await expect(async () => {
    if ((await select.textContent())?.includes(option)) return
    if (!(await item.isVisible())) await select.click({ timeout: 1000 })
    // A long list opens at the chosen option, and the ones far above it do not exist yet.
    if (!(await item.isVisible())) await page.getByRole('listbox').evaluate((list) => list.scrollTo(0, 0), undefined, { timeout: 1000 })
    await item.click({ timeout: 1000 })
    await expect(select).toContainText(option, { timeout: 1000 })
  }).toPass()
}

/** Picks one of the round buttons, or a tile, by the name of the choice. */
export const pick = (page: Page, label: string, option: string): Promise<void> =>
  page.getByRole('radiogroup', { name: label, exact: true }).getByRole('radio', { name: option, exact: true }).check()

export async function pickCategory(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Category/ }).click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole('button', { name: `Category ${name}` })).toBeVisible()
}

/** Calls the API directly as one person, the way an attacker or a script would. */
export interface ApiUser {
  id: string
  username: string
  rpc: (name: string, data: Record<string, unknown>) => Promise<APIResponse>
  get: (path: string) => Promise<APIResponse>
  insert: (table: string, row: Record<string, unknown>) => Promise<APIResponse>
  /** Changes this person's own profile. */
  update: (profile: Record<string, unknown>) => Promise<APIResponse>
  /** Puts a tiny image file at this storage address. */
  upload: (path: string) => Promise<APIResponse>
}

/** A finished account, made through the API because the screens for it have their own tests. */
export async function apiUser(request: APIRequestContext, name: string): Promise<ApiUser> {
  const username = newUsername()
  const email = emailFor(username)
  const headers = { apikey }
  expect((await request.post(`${url}/auth/v1/otp`, { headers, data: { email, create_user: true } })).ok()).toBe(true)
  const token = await readCode(request, email)
  const session = await (await request.post(`${url}/auth/v1/verify`, { headers, data: { email, token, type: 'email' } })).json()
  const signedIn = { apikey, Authorization: `Bearer ${session.access_token}` }
  const { id } = session.user
  const saved = await Promise.all([
    request.put(`${url}/auth/v1/user`, { headers: signedIn, data: { password: PASSWORD } }),
    request.patch(`${url}/rest/v1/profiles?id=eq.${id}`, { headers: signedIn, data: { username, display_name: name } }),
  ])
  expect(saved.map((response) => response.ok())).toEqual([true, true])
  return {
    id,
    username,
    rpc: (rpcName, data) => request.post(`${url}/rest/v1/rpc/${rpcName}`, { headers: signedIn, data }),
    get: (path) => request.get(`${url}${path}`, { headers: signedIn }),
    insert: (table, row) => request.post(`${url}/rest/v1/${table}`, { headers: signedIn, data: row }),
    update: (profile) => request.patch(`${url}/rest/v1/profiles?id=eq.${id}`, { headers: signedIn, data: profile }),
    upload: (path) => request.post(`${url}${path}`, { headers: { ...signedIn, 'content-type': 'image/webp' }, data: Buffer.from('RIFF') }),
  }
}

export interface ApiGroup {
  id: string
  /** Member ids by name. */
  members: Record<string, string>
}

/** A group owned by the first user, joined by the others, with guests. */
export async function apiGroup(owner: ApiUser, others: ApiUser[], guests: string[] = [], currency = 'INR'): Promise<ApiGroup> {
  const id = randomUUID()
  const ok = async (response: Promise<APIResponse>) => {
    const settled = await response
    expect(settled.ok(), await settled.text()).toBe(true)
    return settled
  }
  await ok(owner.rpc('create_group', { p_id: id, p_name: 'Goa trip', p_type: 'trip', p_currency: currency }))
  if (others.length > 0) {
    const [invite] = await (await ok(owner.rpc('create_invite', { p_group_id: id }))).json()
    for (const user of others) await ok(user.rpc('join_group', { p_code: invite.code }))
  }
  for (const name of guests) await ok(owner.rpc('add_guest', { p_id: randomUUID(), p_group_id: id, p_name: name }))
  const members: { id: string; display_name: string }[] = await (await ok(owner.get(`/rest/v1/group_members?group_id=eq.${id}&select=id,display_name`))).json()
  return { id, members: Object.fromEntries(members.map((member) => [member.display_name, member.id])) }
}

/** One person pays, and people owe the given amounts in paise. Returns the id of the expense. */
export async function spend(user: ApiUser, group: ApiGroup, payer: string, owed: Record<string, number>, description = 'Dinner'): Promise<string> {
  const id = randomUUID()
  const [category] = await (await user.get('/rest/v1/categories?select=id&limit=1')).json()
  const amount = Object.values(owed).reduce((total, part) => total + part, 0)
  const response = await user.rpc('save_group_expense', {
    p_id: id, p_group_id: group.id, p_description: description, p_amount: amount, p_spent_on: '2026-12-01', p_category_id: category.id,
    p_split_method: 'exact', p_payers: [{ member_id: group.members[payer], amount }],
    p_splits: Object.entries(owed).map(([name, part]) => ({ member_id: group.members[name], amount: part })),
  })
  expect(response.ok(), await response.text()).toBe(true)
  return id
}

/** Opens a page of the app as this person. */
export async function openAs(page: Page, user: ApiUser, path: string): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(path)}`)
  await signIn(page, user.username, PASSWORD)
  await page.waitForURL(`**${path}`)
}

export async function signIn(page: Page, login: string, password: string): Promise<void> {
  await page.getByLabel('Username or email').fill(login)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
