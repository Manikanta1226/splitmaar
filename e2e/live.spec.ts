import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { apiGroup, type ApiGroup, apikey, apiUser, type ApiUser, emailFor, openAs, PASSWORD, saveButton, spend, url } from './helpers'

/** Settles once the server has started to send the changes of a group to this page. */
const listening = (page: Page) =>
  page.waitForEvent('websocket', (socket) => socket.url().includes('/realtime/'))
    .then((socket) => socket.waitForEvent('framereceived', ({ payload }) => String(payload).includes('Subscribed to PostgreSQL')))

async function twoFriends(request: APIRequestContext): Promise<{ asha: ApiUser; bala: ApiUser; group: ApiGroup }> {
  const [asha, bala] = await Promise.all([apiUser(request, 'Asha'), apiUser(request, 'Bala')])
  return { asha, bala, group: await apiGroup(asha, [bala]) }
}

test('what a friend does appears at once while the group is open', async ({ page, request }) => {
  const { asha, bala, group } = await twoFriends(request)
  const live = listening(page)
  await openAs(page, asha, `/groups/${group.id}`)
  await expect(page.getByText('No expenses yet')).toBeVisible()
  await live

  await spend(bala, group, 'Bala', { Asha: 25_000, Bala: 25_000 }, 'Dinner')
  await expect(page.getByText('Bala added “Dinner” (₹500.00)')).toBeVisible()
  await expect(page.getByRole('link', { name: /Dinner/ })).toContainText('Bala paid ₹500.00')
  await expect(page.getByTestId('my-balance')).toContainText('₹250.00')

  // Someone who joins shows up too, and is a part of the next expense.
  const chitra = await apiUser(request, 'Chitra')
  const [invite] = await (await asha.rpc('create_invite', { p_group_id: group.id })).json()
  expect((await chitra.rpc('join_group', { p_code: invite.code })).ok()).toBe(true)
  await expect(page.getByRole('link', { name: '3 people' })).toBeVisible()

  // The user knows what they did themselves.
  await spend(asha, group, 'Asha', { Asha: 10_000 }, 'Taxi')
  await expect(page.getByRole('link', { name: /Taxi/ })).toBeVisible()
  await expect(page.getByText(/^(You|Asha) added/)).toHaveCount(0)
})

interface Change { group_id?: string; summary?: { description?: string } }
const groupsIn = (changes: Change[]) => [...new Set(changes.map((change) => change.group_id))]
const namesIn = (changes: Change[]) => changes.map((change) => change.summary?.description)

test('only members hear about changes in a group', async ({ request }) => {
  const { asha, bala, group } = await twoFriends(request)
  const chitra = await apiUser(request, 'Chitra')
  const own = await apiGroup(chitra, [])

  /** Listens to everything the server is willing to send to this person. */
  async function listen(user: ApiUser) {
    const client = createClient(url, apikey, { auth: { persistSession: false, autoRefreshToken: false } })
    expect((await client.auth.signInWithPassword({ email: emailFor(user.username), password: PASSWORD })).error).toBeNull()
    const heard: Change[] = []
    await new Promise<void>((resolve, reject) => {
      client.channel(randomUUID(), { config: { postgres_changes_options: { wait: true } } })
        .on('postgres_changes', { event: '*', schema: 'public' }, (change) => heard.push(change.new as Change))
        .subscribe((status, error) => {
          if (status === 'SUBSCRIBED') resolve()
          else if (status !== 'CLOSED') reject(error ?? new Error(status))
        })
    })
    return { heard, stop: () => client.removeAllChannels() }
  }
  const [member, stranger] = await Promise.all([listen(bala), listen(chitra)])

  // Deleting an account deletes the groups only that person was in. The server cannot check who may hear of a deleted row.
  const dev = await apiUser(request, 'Dev')
  await apiGroup(dev, [])
  expect((await dev.rpc('delete_my_account', {})).ok()).toBe(true)

  await spend(asha, group, 'Asha', { Asha: 100 }, 'Dinner')
  await expect.poll(() => namesIn(member.heard)).toContain('Dinner')
  // Her own group proves that Chitra's connection works. Changes arrive in order, so the one before was held back.
  await spend(chitra, own, 'Chitra', { Chitra: 100 }, 'Lunch')
  await expect.poll(() => namesIn(stranger.heard)).toContain('Lunch')
  // A busy server may also send what happened in these groups before the two listened.
  expect(groupsIn(member.heard)).toEqual([group.id])
  expect(groupsIn(stranger.heard)).toEqual([own.id])

  // Someone who was removed hears nothing from then on.
  expect((await asha.rpc('remove_member', { p_member_id: group.members.Bala })).ok()).toBe(true)
  member.heard.length = 0
  await spend(asha, group, 'Asha', { Asha: 100 }, 'Secret')
  const other = await apiGroup(bala, [])
  await expect.poll(() => groupsIn(member.heard)).toContain(other.id)
  expect(groupsIn(member.heard)).not.toContain(group.id)
  await Promise.all([member.stop(), stranger.stop()])
})

test('notifications count what friends did, until it has been seen', async ({ page, request }) => {
  const { asha, bala, group } = await twoFriends(request)
  const dinner = await spend(bala, group, 'Bala', { Asha: 25_000, Bala: 25_000 }, 'Dinner')
  expect((await bala.rpc('add_comment', { p_id: randomUUID(), p_expense_id: dinner, p_body: 'Tasty' })).ok()).toBe(true)
  await spend(asha, group, 'Asha', { Asha: 100 }, 'My own')

  await openAs(page, asha, '/')
  const bell = page.getByRole('link', { name: /^Notifications/ })
  await expect(bell).toHaveAccessibleName('Notifications, 3 new')
  await expect(page.getByRole('region', { name: 'What friends did' })).toContainText('Bala commented on “Dinner”')

  await bell.click()
  const rows = page.locator('main').getByRole('listitem')
  await expect(rows).toHaveText([/Bala commented on “Dinner”.*New/, /Bala added “Dinner” \(₹500\.00\).*New/, /Bala joined.*New/])
  await rows.nth(1).getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'Dinner' })).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'What friends did' })).toBeVisible()
  await expect(bell).toHaveAccessibleName('Notifications')

  // Opening the group is seeing it as well.
  await spend(bala, group, 'Bala', { Asha: 100 }, 'Tea')
  await page.goto('/groups')
  await expect(page.getByRole('link', { name: /Goa trip/ })).toContainText('1 new')
  await page.getByRole('link', { name: /Goa trip/ }).click()
  await expect(page.getByRole('link', { name: /Tea/ })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('link', { name: /Goa trip/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Goa trip/ })).not.toContainText('new')
})

test('going back works while a message is on the screen', async ({ page, request }) => {
  const { asha, group } = await twoFriends(request)
  await openAs(page, asha, `/groups/${group.id}`)
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByLabel('Amount', { exact: true }).fill('100')
  await page.getByLabel('What was it for?').fill('Tea')
  await saveButton(page).click()
  await page.getByRole('link', { name: /Tea/ }).click()
  await expect(page.getByRole('heading', { name: 'Tea' })).toBeVisible()
  await expect(page.getByText('Expense added')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Goa trip' })).toBeVisible()
})

test('a change made while a list is still loading is not missing from it', async ({ page, request }) => {
  const { asha, group } = await twoFriends(request)
  const dinner = await spend(asha, group, 'Asha', { Asha: 100 }, 'Dinner')
  // The first answer is made before the comment exists, and arrives after it was saved.
  let release = () => {}
  const saved = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/rest\/v1\/comments\?/, async (route) => {
    const answer = await route.fetch()
    await saved
    await route.fulfill({ response: answer })
  }, { times: 1 })
  await openAs(page, asha, `/groups/${group.id}/expenses/${dinner}`)
  await page.getByLabel('Add a comment').fill('Tasty')
  const reply = page.waitForResponse(/rpc\/add_comment/)
  await page.getByRole('button', { name: 'Send comment' }).click()
  expect((await reply).ok()).toBe(true)
  await expect(page.getByLabel('Add a comment')).toHaveValue('')
  release()
  await expect(page.getByText('Tasty')).toBeVisible()
})
