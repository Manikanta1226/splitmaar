import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { localDate } from '../src/domain/dates'
import { apiGroup, type ApiGroup, apiUser, type ApiUser, choose, createAccount, emailFor, newUsername, openAs, openProfile, pick, requestCode } from './helpers'

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

/** Fails on any WCAG 2.1 A or AA problem that axe can detect on the current screen. */
async function expectAccessible(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'))
  // Not as a script tag: the page allows only scripts of its own.
  await page.evaluate(axeSource)
  const problems = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import('axe-core') }
    const { violations } = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
    return violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.target} ${node.failureSummary}`))
  })
  expect(problems).toEqual([])
}

interface Example {
  asha: ApiUser
  group: ApiGroup
  expenseId: string
}

/** A group with an expense, a comment, a payment and someone with a UPI ID. */
async function exampleGroup(request: APIRequestContext): Promise<Example> {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala], ['Ravi'])
  const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const row = [{ member_id: group.members.Bala, amount: 10_000 }]
  const expenseId = randomUUID()
  const saved = [
    await bala.rpc('save_group_expense', {
      p_id: expenseId, p_group_id: group.id, p_description: 'Dinner', p_amount: 10_000, p_spent_on: '2026-12-01', p_category_id: category.id,
      p_split_method: 'equal', p_payers: row, p_splits: row,
    }),
    await bala.rpc('add_comment', { p_id: randomUUID(), p_expense_id: expenseId, p_body: 'Tasty' }),
    await bala.rpc('record_settlement', {
      p_id: randomUUID(), p_group_id: group.id, p_from_member_id: group.members.Bala, p_to_member_id: group.members.Ravi, p_amount: 5000,
      p_method: 'cash', p_settled_on: '2026-12-01',
    }),
    await bala.update({ upi_id: 'bala@okaxis' }),
  ]
  expect(saved.map((response) => response.ok())).toEqual([true, true, true, true])
  return { asha, group, expenseId }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`screens are accessible in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByText('Enter your password')).toBeVisible()
    await expectAccessible(page)

    // Google asks for this page, and opens it without an account.
    await page.getByRole('link', { name: 'Privacy' }).click()
    await expect(page.getByRole('heading', { name: 'Who can see it' })).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await page.goto('/login/email')
    await expectAccessible(page)
    await requestCode(page, emailFor(newUsername()))
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Change email' }).click()

    await createAccount(page, newUsername(), 'Asha')
    await openProfile(page)
    await page.getByLabel('UPI ID (optional)').fill('bad')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/does not look like a UPI ID/)).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Delete account' }).click()
    await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible()
    await expectAccessible(page)
  })

  test(`group screens are accessible in the ${colorScheme} theme`, async ({ page, request }) => {
    const { asha, group, expenseId } = await exampleGroup(request)
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, '/')
    await expect(page.getByRole('region', { name: 'What friends did' })).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('link', { name: /^Notifications, / }).click()
    await expect(page.getByText('Bala joined')).toBeVisible()
    await expectAccessible(page)

    await page.goto('/groups')
    await expect(page.getByText('Goa trip')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'New group' }).click()
    await page.getByRole('button', { name: 'Create group' }).click()
    await expect(page.getByText('Enter a name')).toBeVisible()
    await expectAccessible(page)

    await page.goto(`/groups/${group.id}`)
    await expect(page.getByText('Not included')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('tab', { name: 'Activity' }).click()
    await expect(page.getByText('Bala commented on “Dinner”')).toBeVisible()
    await expectAccessible(page)

    await page.goto(`/groups/${group.id}/expenses/${expenseId}`)
    await expect(page.getByText('Tasty')).toBeVisible()
    await expectAccessible(page)

    await page.goto(`/groups/${group.id}/settings`)
    await expect(page.getByText('Guest without an account')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Invite people' }).click()
    await expect(page.getByRole('img', { name: 'QR code to join' })).toBeVisible()
    await expectAccessible(page)
    const link = await page.getByLabel('Invite link').inputValue()
    await page.goto(link)
    await expect(page.getByText('You are already in this group.')).toBeVisible()
    await expectAccessible(page)
  })

  test(`balances and payments are accessible in the ${colorScheme} theme`, async ({ page, request, context, isMobile }) => {
    const { asha, group } = await exampleGroup(request)
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, `/groups/${group.id}?tab=balances`)
    await expect(page.getByText('Bala paid Ravi ₹50.00')).toBeVisible()
    await expect(page.getByText('Owes ₹50.00')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Record a payment' }).click()
    await page.getByLabel('Amount', { exact: true }).fill('10')
    await choose(page, 'Who received it', 'Bala')
    await pick(page, 'How', 'UPI')
    if (isMobile) await page.getByRole('button', { name: 'Show QR code' }).click()
    await expect(page.getByRole('img', { name: 'QR code to pay Bala ₹10.00' })).toBeVisible()
    await expect(page.getByRole('option')).toHaveCount(0)
    await expectAccessible(page)
    if (!isMobile) return
    await context.grantPermissions(['clipboard-write'])
    await page.getByRole('button', { name: 'Copy UPI ID' }).click()
    await expect(page.getByText('Did the payment go through?')).toBeVisible()
    await expectAccessible(page)
  })

  test(`personal screens are accessible in the ${colorScheme} theme`, async ({ page, request }) => {
    const { asha } = await exampleGroup(request)
    const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
    const today = localDate()
    const made = [
      await asha.rpc('save_personal_expense', { p_id: randomUUID(), p_amount: 10_000, p_currency: 'INR', p_spent_on: today, p_category_id: category.id, p_description: 'Books' }),
      await asha.rpc('save_personal_expense', { p_id: randomUUID(), p_amount: 10_000, p_currency: 'USD', p_spent_on: today, p_category_id: category.id }),
      await asha.insert('budgets', { user_id: asha.id, amount: 12_000 }),
      await asha.insert('budgets', { user_id: asha.id, category_id: category.id, amount: 5000 }),
      await asha.insert('recurring_expenses', { user_id: asha.id, amount: 100, category_id: category.id, frequency: 'monthly', start_on: today, next_on: today }),
      await asha.insert('categories', { id: randomUUID(), owner_id: asha.id, name: 'Pets' }),
    ]
    expect(made.map((response) => response.ok())).toEqual(made.map(() => true))
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, '/')
    await expect(page.getByText('of the budget used')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Add expense' }).click()
    await expect(page.getByText('Only you see it')).toBeVisible()
    await expectAccessible(page)

    await page.goto('/personal')
    await expect(page.getByText('Books')).toBeVisible()
    await page.getByRole('button', { name: 'Filters' }).click()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Categories' }).click()
    await expect(page.getByRole('button', { name: 'Change Pets' })).toBeVisible()
    await expectAccessible(page)

    await page.goto('/personal?tab=budgets')
    await expect(page.getByRole('progressbar')).toHaveCount(2)
    await expectAccessible(page)
    await page.goto('/personal?tab=recurring')
    await expect(page.getByText(/Every month/)).toBeVisible()
    await expectAccessible(page)
    await page.goto('/personal/new?repeat=monthly')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Enter an amount like 250 or 250.50')).toBeVisible()
    await expectAccessible(page)

    await page.goto('/insights')
    await page.getByText('Show as a table').click()
    await expect(page.getByRole('row')).toHaveCount(7)
    await expectAccessible(page)
  })

  test(`friends, statistics and the import are accessible in the ${colorScheme} theme`, async ({ page, request }) => {
    const { asha, group } = await exampleGroup(request)
    await asha.update({ upi_id: 'asha@okaxis' })
    const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
    const row = (name: string) => [{ member_id: group.members[name], amount: 30_000 }]
    const foreignId = randomUUID()
    const today = localDate()
    const made = [
      await asha.rpc('save_group_expense', {
        p_id: foreignId, p_group_id: group.id, p_description: 'Market', p_amount: 30_000, p_spent_on: today, p_category_id: category.id, p_split_method: 'exact',
        p_payers: row('Asha'), p_splits: row('Bala'), p_original_currency: 'THB', p_original_amount: 10_000, p_exchange_rate: 3,
      }),
      await asha.rpc('repeat_expense', { p_id: randomUUID(), p_expense_id: foreignId, p_frequency: 'monthly', p_today: today }),
      await asha.rpc('set_group_budget', { p_group_id: group.id, p_amount: 45_000, p_until: today }),
    ]
    expect(made.map((response) => response.ok())).toEqual([true, true, true])
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, `/groups/${group.id}`)
    await expect(page.getByText('1 repeating bill')).toBeVisible()
    await page.getByText('1 repeating bill').click()
    await expect(page.getByText('Group budget')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Change the group budget' }).click()
    await expectAccessible(page)

    await page.goto(`/groups/${group.id}/stats`)
    await expect(page.getByText('Person by person')).toBeVisible()
    await expectAccessible(page)
    await page.goto(`/groups/${group.id}/expenses/${foreignId}`)
    await expect(page.getByText(/at 3 INR for 1 THB/)).toBeVisible()
    await expect(page.getByText('History')).toBeVisible()
    await expectAccessible(page)

    await page.goto(`/groups/${group.id}?tab=balances`)
    await page.getByRole('button', { name: /^Ask Bala/ }).click()
    await expect(page.getByRole('img', { name: /^QR code to pay you/ })).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Spin the wheel' }).click()
    await page.getByRole('button', { name: 'Spin', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('status')).toHaveText(/!$/)
    await expectAccessible(page)

    await page.goto('/friends')
    await expect(page.getByText('To settle')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('link', { name: /Bala/ }).click()
    await expect(page.getByText('Your groups together')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'They paid me' }).click()
    await expect(page.getByText('Bala paid you')).toBeVisible()
    await expectAccessible(page)

    await page.goto('/groups/import')
    await page.getByLabel('Choose the file from Splitwise').setInputFiles({
      name: 'goa.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Date,Description,Category,Cost,Currency,Asha,Ravi\n2026-12-01,Dinner,Dining out,90.00,INR,45.00,-45.00\n2026-12-01,?,General,x,INR,1,-1\n2026-12-01,Tea,General,5.00,THB,5.00,-5.00'),
    })
    await expect(page.getByText('Which one is you?')).toBeVisible()
    await expect(page.getByText('1 line could not be read')).toBeVisible()
    await expectAccessible(page)

    await page.goto('/add?text=' + encodeURIComponent('Dinner 1200 with Bala'))
    await expect(page.getByText('₹1,200.00')).toBeVisible()
    await expectAccessible(page)
  })

  test(`the month ahead is accessible in the ${colorScheme} theme`, async ({ page, request, isMobile }) => {
    await page.clock.setFixedTime(new Date('2026-11-20T10:00:00'))
    const asha = await apiUser(request, 'Asha')
    const [food, other] = await (await asha.get('/rest/v1/categories?select=id&limit=2')).json()
    const rows: [string, number, string][] = [
      ['2026-10-02', 900, food.id], ['2026-10-25', 700, food.id], ['2026-11-01', 5000, other.id], ['2026-11-04', 100, food.id], ['2026-11-07', 200, food.id],
      ['2026-11-11', 300, food.id], ['2026-11-15', 400, food.id], ['2026-11-28', 300, food.id],
    ]
    for (const [on, amount, id] of rows) {
      expect((await asha.rpc('save_personal_expense', { p_id: randomUUID(), p_amount: amount * 100, p_currency: 'INR', p_spent_on: on, p_category_id: id })).ok()).toBe(true)
    }
    await asha.insert('budgets', { user_id: asha.id, amount: 1_000_000 })
    await asha.insert('recurring_expenses', { user_id: asha.id, amount: 100, category_id: food.id, frequency: 'monthly', start_on: '2026-11-25', next_on: '2026-11-25' })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, '/')
    await expect(page.getByText('Coming up')).toBeVisible()
    await expect(page.getByTestId('safe-per-day')).toBeVisible()
    await expectAccessible(page)
    await page.goto('/insights')
    await expect(page.getByRole('radiogroup', { name: 'Spending on each day' })).toBeVisible()
    await expect(page.getByText('What changed since Oct')).toBeVisible()
    await expectAccessible(page)
    if (isMobile) return
    await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
    await expect(page.getByText('Search in this list')).toBeVisible()
    await expectAccessible(page)
  })

  test(`the expense form is accessible in the ${colorScheme} theme`, async ({ page, request }) => {
    const asha = await apiUser(request, 'Asha')
    const group = await apiGroup(asha, [], ['Bala', 'Ravi'])
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openAs(page, asha, `/groups/${group.id}/expenses/new`)
    await page.getByLabel('Amount', { exact: true }).fill('100')
    await page.getByRole('checkbox', { name: 'Several people paid' }).check()
    await expect(page.getByText('Enter who paid what')).toBeVisible()
    await expectAccessible(page)
    for (const method of ['Amounts', 'Percent', 'Shares', 'Items']) {
      await pick(page, 'How to split', method)
      await expectAccessible(page)
    }
    await page.getByRole('button', { name: 'Paid in another currency' }).click()
    await expect(page.getByRole('button', { name: /THB/ })).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: /THB/ }).click()
    await page.getByLabel('1 THB in INR').fill('0')
    await expectAccessible(page)
  })
}
