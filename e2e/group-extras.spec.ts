import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { addDays, formatDate, formatDay, formatShortDate, localDate } from '../src/domain/dates'
import { apiGroup, apiUser, openAs, pick, saveButton, spend } from './helpers'

const today = localDate()
const dialog = (page: Page) => page.getByRole('dialog')
const amount = (page: Page) => page.getByLabel('Amount', { exact: true })
const share = (page: Page, name: string) => page.getByTestId(`share-${name}`)

async function fillExpense(page: Page, rupees: string, name: string) {
  await amount(page).fill(rupees)
  await page.getByLabel('What was it for?').fill(name)
}

test('a bill in another currency', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala'])
  const asked: { url: string; referer?: string }[] = []
  let isDown = true
  await page.route('https://api.frankfurter.dev/**', async (route) => {
    asked.push({ url: route.request().url(), referer: route.request().headers().referer })
    return isDown ? route.abort() : route.fulfill({ json: { date: '2026-12-11', base: 'THB', quote: 'INR', rate: 2.7526 } })
  })
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await fillExpense(page, '1000', 'Night market')
  await page.getByLabel('Date').fill('2026-12-12')
  await page.getByRole('button', { name: 'Paid in another currency' }).click()
  await dialog(page).getByRole('button', { name: /THB/ }).click()
  await saveButton(page).click()
  await expect(page.getByText('Enter a rate like 2.75')).toBeVisible()
  // No service, no problem: the rate can be typed.
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect(page.getByText('No rate was found. Type the one you paid.')).toBeVisible()
  await page.getByLabel('1 THB in INR').fill('2.5')
  await expect(page.getByText('THB 1,000.00 is ₹2,500.00 in this group.')).toBeVisible()
  isDown = false
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect(page.getByText('The rate of 11 Dec 2026.')).toBeVisible()
  await expect(page.getByLabel('1 THB in INR')).toHaveValue('2.7526')
  await expect(share(page, 'Bala')).toHaveText('₹1,376.30')
  await saveButton(page).click()
  await page.getByRole('link', { name: 'Night market' }).click()
  await expect(page.getByText('Paid THB 1,000.00, at 2.7526 INR for 1 THB')).toBeVisible()
  // The service hears two currencies and a date, and not who asks or from where.
  expect(new Set(asked.map(({ url }) => url))).toEqual(new Set(['https://api.frankfurter.dev/v2/rate/THB/INR?date=2026-12-12']))
  expect(asked.every(({ referer }) => referer === undefined)).toBe(true)

  // The next bill there starts with the same rate, and an edit shows what was typed.
  await page.goto(`/groups/${group.id}/expenses/new`)
  await page.getByRole('radio', { name: 'THB' }).check()
  await expect(page.getByLabel('1 THB in INR')).toHaveValue('2.7526')
  await page.getByRole('radio', { name: 'INR' }).check()
  await expect(page.getByLabel('1 THB in INR')).toHaveCount(0)
  await page.goto(`/groups/${group.id}`)
  await page.getByRole('link', { name: 'Night market' }).click()
  await page.getByRole('link', { name: 'Edit expense' }).click()
  await expect(amount(page)).toHaveValue('1000')
  await expect(page.getByRole('radio', { name: 'THB' })).toBeChecked()
})

test('a bill that comes back, and one that is added again', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala'])
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await fillExpense(page, '60', 'Milk')
  await pick(page, 'Repeat', 'Every week')
  await saveButton(page).click()
  await expect(page.getByText('1 repeating bill')).toBeVisible()
  await expect(page.getByText(`next is Milk on ${formatDate(addDays(today, 7))}`)).toBeVisible()

  await page.goto('/')
  const bill = page.getByRole('region', { name: 'Coming up' }).getByRole('listitem').first()
  await expect(bill).toContainText('Milk')
  await expect(bill).toContainText(`${formatDay(addDays(today, 7))} · Your share in Goa trip`)
  await expect(bill).toContainText('₹30.00')

  await page.goto(`/groups/${group.id}`)
  await page.getByRole('link', { name: 'Milk' }).first().click()
  await expect(page.getByText(`Every week, next on ${formatDate(addDays(today, 7))}`)).toBeVisible()
  await page.getByRole('link', { name: 'Add again' }).click()
  await expect(amount(page)).toHaveValue('60')
  await expect(page.getByLabel('What was it for?')).toHaveValue('Milk')
  await amount(page).fill('64')
  await saveButton(page).click()
  await expect(page.getByText('You paid ₹64.00')).toBeVisible()

  await page.getByRole('link', { name: 'Milk' }).filter({ hasText: '₹60.00' }).click()
  await page.getByRole('button', { name: 'Stop repeating' }).click()
  await expect(page.getByRole('button', { name: 'Repeat', exact: true })).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  await expect(page.getByText('You paid ₹60.00')).toBeVisible()
  await expect(page.getByText('1 repeating bill')).toHaveCount(0)
})

test('undo right away, or bring it back later', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  const expenseId = await spend(asha, group, 'Asha', { Asha: 10_000, Bala: 10_000 })
  const openExpense = page.getByRole('link', { name: 'Dinner' })
  const remove = async () => {
    await page.getByRole('button', { name: 'Delete expense' }).click()
    await dialog(page).getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('No expenses yet')).toBeVisible()
  }
  await openAs(page, asha, `/groups/${group.id}`)
  await openExpense.click()
  await remove()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(openExpense).toBeVisible()
  await expect(page.getByTestId('my-balance')).toHaveText('You are owed ₹100.00', { useInnerText: true })

  await openExpense.click()
  await remove()
  await page.goto(`/groups/${group.id}?tab=activity`)
  // Only the last deletion can be taken back.
  await expect(page.getByRole('button', { name: /^Bring back/ })).toHaveCount(1)
  await page.getByRole('button', { name: /^Bring back/ }).click()
  await expect(page.getByText('The expense is back')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Bring back/ })).toHaveCount(0)
  await page.goto(`/groups/${group.id}/expenses/${expenseId}`)
  // The history of this one expense: added, deleted, back, deleted, back.
  const history = page.locator('section', { has: page.getByRole('heading', { name: 'History' }) })
  await expect(history.getByRole('listitem')).toHaveCount(5)

  // The same for a payment.
  await page.goto(`/groups/${group.id}?tab=balances`)
  await page.getByRole('button', { name: /^Settle up: / }).click()
  await dialog(page).getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
  await page.getByRole('button', { name: /^Delete payment/ }).click()
  await dialog(page).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByTestId('balance-Bala')).toContainText('Owes ₹100.00')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
})

test('the usual split is where new expenses start', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala'])
  const usual = page.getByRole('checkbox', { name: 'Use this split for new expenses too' })
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await fillExpense(page, '300', 'Rent')
  await expect(usual).toHaveCount(0)
  await pick(page, 'How to split', 'Shares')
  await page.getByRole('textbox', { name: 'You', exact: true }).fill('2')
  await expect(share(page, 'Bala')).toHaveText('₹100.00')
  await usual.check()
  await saveButton(page).click()
  await expect(page.getByRole('link', { name: 'Rent' })).toContainText('You lent₹100.00')

  await page.getByRole('button', { name: 'Add expense' }).click()
  await fillExpense(page, '30', 'Tea')
  await expect(page.getByRole('radio', { name: 'Shares' })).toBeChecked()
  await expect(share(page, 'You')).toHaveText('₹20.00')
  await expect(usual).toHaveCount(0)
  await pick(page, 'How to split', 'Equally')
  await expect(share(page, 'You')).toHaveText('₹15.00')
  await saveButton(page).click()
  await expect(page.getByRole('link', { name: 'Tea' })).toContainText('You lent₹15.00')
})

test('a budget and the statistics of a group', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala'])
  await openAs(page, asha, `/groups/${group.id}/stats`)
  await expect(page.getByText('Nothing to count yet')).toBeVisible()
  await page.getByRole('button', { name: 'Set a budget for the group' }).click()
  await dialog(page).getByLabel('All of you together').fill('1000')
  const until = addDays(today, 9)
  await dialog(page).getByLabel('Last day (optional)').fill(until)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await spend(asha, group, 'Asha', { Asha: 20_000, Bala: 5000 }, 'Dinner')
  await spend(asha, group, 'Bala', { Asha: 5000, Bala: 5000 }, 'Taxi, "late"')
  await page.reload()

  await expect(page.getByText('₹350.00 of ₹1,000.00')).toBeVisible()
  await expect(page.getByText('₹650.00 left')).toBeVisible()
  await expect(page.getByText(`₹65 a day until ${formatShortDate(until)}`)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Goa trip spent' }).locator('..')).toContainText('₹350.00')
  await expect(page.getByText('2 expenses')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Bala' })).toContainText('₹100.00Paid ₹100.00')
  await expect(page.getByRole('link', { name: 'Dinner' })).toContainText('₹250.00')

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
  expect(file.suggestedFilename()).toBe('Goa-trip.csv')
  const lines = (await readFile(await file.path(), 'utf8')).replace(/^\uFEFF/, '').trim().split(/\r?\n/)
  expect(lines[0]).toBe('Date,Description,Category,Cost,Currency,Asha,Bala')
  expect(lines.slice(1).sort()).toEqual([
    expect.stringMatching(/^2026-12-01,"Taxi, ""late""",[^,]+,100,INR,-50,50$/), expect.stringMatching(/^2026-12-01,Dinner,[^,]+,250,INR,50,-50$/),
  ].sort((a, b) => String(a).localeCompare(String(b))))
  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share a picture' }).click()])
  expect(picture.suggestedFilename()).toBe('Goa-trip.png')
  // A PNG that is not empty.
  const bytes = await readFile(await picture.path())
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  expect(bytes.length).toBeGreaterThan(20_000)

  // A category leads to its expenses, and the search looks in the names.
  await page.getByRole('main').getByRole('listitem').getByRole('link').first().click()
  await expect(page).toHaveURL(/category=/)
  await expect(page.getByRole('link', { name: 'Dinner' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search expenses' }).fill('taxi')
  await expect(page.getByRole('link', { name: 'Dinner' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Taxi, "late"' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search expenses' }).fill('100%')
  await page.getByRole('button', { name: 'Show all', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Dinner' })).toBeVisible()

  await page.getByRole('button', { name: 'Change the group budget' }).click()
  await dialog(page).getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('Group budget')).toHaveCount(0)
})

test('who pays next, and the wheel', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala', 'Ravi'])
  await spend(asha, group, 'Asha', { Asha: 1000, Bala: 1000, Ravi: 3000 })
  await openAs(page, asha, `/groups/${group.id}?tab=balances`)
  await expect(page.getByText('Ravi, because they owe the group the most.')).toBeVisible()
  await page.getByRole('button', { name: 'Spin the wheel' }).click()
  await dialog(page).getByRole('button', { name: 'Spin', exact: true }).click()
  await expect(dialog(page).getByRole('status')).toHaveText(/^(You pay|Bala pays|Ravi pays)!$/)
})
