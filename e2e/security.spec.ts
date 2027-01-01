import { expect, test, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { localDate } from '../src/domain/dates'
import {
  apiGroup, apikey, apiUser, type ApiUser, createAccount, emailFor, enterCode, expectSignedInAs, finishAccount, newUsername, openAs, PASSWORD, readCode, requestCode, url,
} from './helpers'

// These call the API directly, the way an attacker would.

const register = (request: APIRequestContext, email: string) =>
  request.post(`${url}/auth/v1/signup`, { headers: { apikey }, data: { email, password: PASSWORD } })

const signInDirectly = (request: APIRequestContext, email: string, password: string) =>
  request.post(`${url}/auth/v1/token?grant_type=password`, { headers: { apikey }, data: { email, password } })

test('registering someone else\'s email first does not give access to their account', async ({ page, request }) => {
  const username = newUsername()
  const email = emailFor(username)
  const attack = await register(request, email)
  expect(await attack.json()).not.toHaveProperty('access_token')
  expect((await signInDirectly(request, email, PASSWORD)).ok()).toBe(false)

  // The owner signs up later. Entering the code must not activate the attacker's password.
  await page.waitForTimeout(1100) // a second email to one address needs a second in between
  await page.goto('/login/email')
  await requestCode(page, email)
  await enterCode(page, await readCode(request, email, 2))
  await expect(page.getByRole('heading', { name: 'Finish your account' })).toBeVisible()
  expect((await signInDirectly(request, email, PASSWORD)).ok()).toBe(false)
  await finishAccount(page, username, 'Owner')
  await expectSignedInAs(page, username)
})

test('the same holds for password sign-ups made directly through the API', async ({ page, request }) => {
  const email = emailFor(newUsername())
  await register(request, email)
  await page.waitForTimeout(1100)
  await request.post(`${url}/auth/v1/signup`, { headers: { apikey }, data: { email, password: 'the-owners-choice-3' } })
  const verified = await request.post(`${url}/auth/v1/verify`, {
    headers: { apikey },
    data: { email, token: await readCode(request, email, 2), type: 'email' },
  })
  expect(verified.ok()).toBe(true)
  // Here Supabase itself would keep the first password. The database trigger discards it.
  expect((await signInDirectly(request, email, PASSWORD)).ok()).toBe(false)
})

test('username sign-in reveals nothing without the password, and stops guessing', async ({ page, request }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  const ask = (name: string, password: string) =>
    request.post(`${url}/rest/v1/rpc/login_email`, { headers: { apikey }, data: { p_username: name, p_password: password } })

  expect(await (await ask(username, 'wrong')).json()).toBeNull()
  expect(await (await ask(newUsername(), 'wrong')).json()).toBeNull()
  expect(await (await ask(username, PASSWORD)).json()).toBe(emailFor(username))

  // 30 guesses at once: only 10 are checked, and then even the right password waits.
  const guesses = await Promise.all(Array.from({ length: 30 }, (_, index) => ask(username, `guess-${index}`)))
  expect(guesses.filter((response) => response.ok())).toHaveLength(10)
  expect((await (await ask(username, PASSWORD)).json()).code).toBe('SK429')
})

test('asking for a reset code does not reveal who has an account', async ({ request }) => {
  const response = await request.post(`${url}/auth/v1/recover`, { headers: { apikey }, data: { email: emailFor(newUsername()) } })
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({})
})

test('a signed-in user reads only their own profile and cannot write group data', async ({ page, request }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  const session = await (await signInDirectly(request, emailFor(username), PASSWORD)).json()
  const headers = { apikey, Authorization: `Bearer ${session.access_token}` }

  const profiles = await (await request.get(`${url}/rest/v1/profiles?select=id`, { headers })).json()
  expect(profiles).toEqual([{ id: session.user.id }])

  const invites = await request.get(`${url}/rest/v1/group_invites?select=code`, { headers })
  expect(invites.status()).toBe(403)
  const group = await request.post(`${url}/rest/v1/groups`, { headers, data: { name: 'Mine' } })
  expect(group.status()).toBe(403)
})

test('a non-member cannot read or change a group by any route', async ({ request }) => {
  const [asha, bala, chitra] = await Promise.all(['Asha', 'Bala', 'Chitra'].map((name) => apiUser(request, name))) as [ApiUser, ApiUser, ApiUser]
  const group = await apiGroup(asha, [bala])
  const mine = await apiGroup(chitra, [])
  const [food] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const expense = (id: string, groupId: string, memberId: string) => ({
    p_id: id, p_group_id: groupId, p_description: 'Dinner', p_amount: 100, p_spent_on: '2026-12-01', p_category_id: food.id, p_split_method: 'equal',
    p_payers: [{ member_id: memberId, amount: 100 }], p_splits: [{ member_id: memberId, amount: 100 }],
  })
  const expenseId = randomUUID()
  expect((await asha.rpc('save_group_expense', expense(expenseId, group.id, group.members.Asha!))).ok()).toBe(true)
  expect((await asha.rpc('repeat_expense', { p_id: randomUUID(), p_expense_id: expenseId, p_frequency: 'monthly', p_today: localDate() })).ok()).toBe(true)
  const receipt = `${group.id}/${expenseId}/${randomUUID()}.webp`
  const settlement = (id: string, groupId: string, from: string, to: string) => ({
    p_id: id, p_group_id: groupId, p_from_member_id: from, p_to_member_id: to, p_amount: 100, p_method: 'cash', p_settled_on: '2026-12-01',
  })
  const paymentId = randomUUID()
  expect((await asha.rpc('record_settlement', settlement(paymentId, group.id, group.members.Bala!, group.members.Asha!))).ok()).toBe(true)
  const upload = (token: ApiUser, path: string) => token.upload(`/storage/v1/object/receipts/${path}`)
  expect((await upload(asha, receipt)).ok()).toBe(true)

  // Every table returns nothing. Bala is the check that there is something to see.
  for (const table of ['groups', 'group_members', 'expenses', 'expense_payers', 'expense_splits', 'settlements', 'activity_log', 'group_recurring']) {
    const filter = table === 'groups' ? `id=eq.${group.id}` : table === 'group_members' ? `select=id,role&group_id=eq.${group.id}` : `group_id=eq.${group.id}`
    expect(await (await bala.get(`/rest/v1/${table}?${filter}`)).json(), table).not.toEqual([])
    expect(await (await chitra.get(`/rest/v1/${table}?${filter}`)).json(), table).toEqual([])
  }
  expect(await (await chitra.get(`/rest/v1/groups?id=eq.${mine.id}&select=*,group_members(id),expenses(*)`)).json()).toMatchObject([{ expenses: [] }])

  expect(await (await chitra.rpc('my_groups', {})).json()).toMatchObject([{ id: mine.id }])

  // Every function refuses.
  const calls: [string, Record<string, unknown>][] = [
    ['create_group', { p_id: group.id, p_name: 'x', p_type: 'trip', p_currency: 'INR' }],
    ['update_group', { p_group_id: group.id, p_name: 'x' }],
    ['update_group', { p_group_id: group.id, p_simplify_debts: false }],
    ['add_guest', { p_id: randomUUID(), p_group_id: group.id, p_name: 'x' }],
    ['remove_member', { p_member_id: group.members.Bala }],
    ['create_invite', { p_group_id: group.id }],
    ['revoke_invites', { p_group_id: group.id }],
    ['save_group_expense', expense(randomUUID(), group.id, group.members.Asha!)],
    ['save_group_expense', { ...expense(expenseId, mine.id, mine.members.Chitra!), p_version: 1 }],
    ['delete_expense', { p_id: expenseId, p_version: 1 }],
    ['add_comment', { p_id: randomUUID(), p_expense_id: expenseId, p_body: 'x' }],
    ['group_balances', { p_group_id: group.id }],
    ['group_debts', { p_group_id: group.id }],
    ['record_settlement', settlement(randomUUID(), group.id, group.members.Bala!, group.members.Asha!)],
    ['record_settlement', settlement(paymentId, mine.id, mine.members.Chitra!, mine.members.Chitra!)],
    ['delete_settlement', { p_id: paymentId }],
    ['restore_expense', { p_id: expenseId }],
    ['restore_settlement', { p_id: paymentId }],
    ['repeat_expense', { p_id: randomUUID(), p_expense_id: expenseId, p_frequency: 'weekly', p_today: localDate() }],
    ['stop_repeating', { p_expense_id: expenseId }],
    ['set_group_budget', { p_group_id: group.id, p_amount: 100 }],
    ['set_usual_split', { p_group_id: group.id }],
    ['remind', { p_member_id: group.members.Bala }],
    ['group_stats', { p_group_id: group.id }],
    ['record_settlements', { p_payments: [{ id: randomUUID(), group_id: group.id, from_member_id: group.members.Bala, to_member_id: group.members.Asha, amount: 100, method: 'cash', settled_on: '2026-12-01' }] }],
    ['import_records', { p_group_id: group.id, p_payments: [{ id: randomUUID(), from_member_id: group.members.Bala, to_member_id: group.members.Asha, amount: 100, settled_on: '2026-12-01' }] }],
  ]
  for (const [name, data] of calls) {
    const response = await chitra.rpc(name, data)
    expect([name, response.status(), (await response.json()).code]).toEqual([name, 403, '42501'])
  }
  expect((await chitra.rpc('join_group', { p_code: 'AAAAAAAAAA' })).ok()).toBe(false)
  // What goes over all groups has only her own.
  expect(await (await chitra.rpc('my_circle', {})).json()).toMatchObject([{ group_id: mine.id }])
  for (const data of [{}, { p_group_id: group.id }]) expect(await (await chitra.rpc('group_repeats', data)).json()).toEqual([])
  expect(await (await chitra.rpc('daily_spending', { p_from: '2026-01-01', p_to: '2026-12-31' })).json()).toEqual([])

  // Asha's UPI ID is for the people in her groups only.
  expect(await (await bala.get(`/rest/v1/profiles?id=eq.${asha.id}&select=upi_id`)).json()).toHaveLength(1)
  expect(await (await chitra.get(`/rest/v1/profiles?id=eq.${asha.id}&select=upi_id`)).json()).toEqual([])

  // Neither are the receipts reachable.
  expect((await bala.get(`/storage/v1/object/authenticated/receipts/${receipt}`)).ok()).toBe(true)
  expect((await chitra.get(`/storage/v1/object/authenticated/receipts/${receipt}`)).ok()).toBe(false)
  expect((await request.get(`${url}/storage/v1/object/public/receipts/${receipt}`)).ok()).toBe(false)
  expect((await upload(chitra, `${group.id}/${expenseId}/${randomUUID()}.webp`)).ok()).toBe(false)
})

test('nobody else can read or change personal data', async ({ request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  // Sharing a group gives no access either.
  await apiGroup(asha, [bala])
  const [food] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const expenseId = randomUUID()
  const save = (user: ApiUser, version?: number) =>
    user.rpc('save_personal_expense', { p_id: expenseId, p_version: version, p_amount: 100, p_currency: 'INR', p_spent_on: '2026-12-01', p_category_id: food.id })
  expect((await save(asha)).ok()).toBe(true)
  const made = await Promise.all([
    asha.insert('categories', { id: randomUUID(), owner_id: asha.id, name: 'Secret' }),
    asha.insert('budgets', { user_id: asha.id, amount: 100 }),
    asha.insert('recurring_expenses', { user_id: asha.id, amount: 100, category_id: food.id, frequency: 'monthly', start_on: '2026-12-01', next_on: '2026-12-01' }),
  ])
  expect(made.map((response) => response.status())).toEqual([201, 201, 201])

  for (const query of [`expenses?owner_id=eq.${asha.id}`, `categories?owner_id=eq.${asha.id}`, `budgets?user_id=eq.${asha.id}`, `recurring_expenses?user_id=eq.${asha.id}`]) {
    expect(await (await asha.get(`/rest/v1/${query}`)).json(), query).toHaveLength(1)
    expect(await (await bala.get(`/rest/v1/${query}`)).json(), query).toEqual([])
  }
  const refused = [
    await save(bala), await save(bala, 1), await bala.rpc('delete_expense', { p_id: expenseId, p_version: 1 }),
    await bala.insert('budgets', { user_id: asha.id, amount: 1 }),
    await bala.insert('categories', { id: randomUUID(), owner_id: asha.id, name: 'x' }),
    await bala.insert('recurring_expenses', { user_id: asha.id, amount: 1, category_id: food.id, frequency: 'monthly', start_on: '2026-12-01', next_on: '2026-12-01' }),
    // Not even their own rows can skip the checks of the function.
    await bala.insert('expenses', { id: randomUUID(), owner_id: bala.id, amount: 1, currency: 'INR', spent_on: '2026-12-01', category_id: food.id }),
  ]
  expect(refused.map((response) => response.status())).toEqual(refused.map(() => 403))
  for (const name of ['monthly_spending', 'daily_spending', 'export_spending']) {
    expect(await (await bala.rpc(name, { p_from: '2026-01-01', p_to: '2026-12-31' })).json(), name).toEqual([])
  }
})

test('a signed-out caller can only ping', async ({ request }) => {
  const headers = { apikey }
  expect((await request.get(`${url}/rest/v1/profiles?select=id`, { headers })).status()).toBe(401)
  expect((await request.post(`${url}/rest/v1/rpc/delete_my_account`, { headers })).status()).toBe(401)
  expect((await request.post(`${url}/rest/v1/rpc/preview_invite`, { headers, data: { p_code: 'AAAAAAAAAA' } })).status()).toBe(401)
  const ping = await request.post(`${url}/rest/v1/rpc/ping`, { headers })
  expect(await ping.json()).toBe(1)
})

test('signed-out visitors go to login, and "next" cannot leave the site', async ({ page, baseURL }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/login?next=//evil.example')
  await page.getByRole('link', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/next=/)
  const username = newUsername()
  await requestCode(page, emailFor(username))
  await enterCode(page, await readCode(page.request, emailFor(username)))
  await finishAccount(page, username, 'Asha')
  await expect(page).toHaveURL(`${baseURL}/`)
})

test('Google sign-in starts with PKCE', async ({ page, baseURL }) => {
  await page.goto('/login')
  await page.route('**/auth/v1/authorize**', (route) => route.abort())
  const started = page.waitForRequest('**/auth/v1/authorize**')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  const query = new URL((await started).url()).searchParams
  expect(query.get('provider')).toBe('google')
  expect(query.get('code_challenge')).toBeTruthy()
  expect(query.get('redirect_to')).toBe(`${baseURL}/auth/callback`)
})

test('the security rules of the page refuse nothing that belongs to the app', async ({ page, request }) => {
  const refused: string[] = []
  page.on('console', (message) => { if (message.text().includes('Content Security Policy')) refused.push(message.text().slice(0, 200)) })
  await openAs(page, await apiUser(request, 'Asha'), '/')
  for (const path of ['/groups', '/friends', '/personal', '/profile', '/add']) await page.goto(path, { waitUntil: 'networkidle' })
  // The font with the currency signs is a file of its own.
  expect(await page.evaluate(async () => (await document.fonts.load('16px "Anek Latin"', '₹')).map(({ status }) => status))).toEqual(['loaded'])
  expect(refused).toEqual([])
})
