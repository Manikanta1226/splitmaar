import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { addMonths, formatDate, formatDay, formatMonth, localDate, monthOf } from '../src/domain/dates'
import { apiGroup, apiUser, type ApiUser, choose, createAccount, homeHeading, newUsername, openAs, pick, pickCategory, saveButton } from './helpers'

// Dates are worked out from today, so these pass on every day of the year.
const daysAgo = (count: number) => {
  const date = new Date()
  return localDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() - count))
}
const today = daysAgo(0)
const month = monthOf(today)
const lastMonth = addMonths(month, -1)

const rows = (page: Page, text: string | RegExp) => page.getByRole('listitem').filter({ hasText: text })

/** The expenses under the heading of one day. */
const onDay = (page: Page, date: string) =>
  page.locator('section', { has: page.getByRole('heading', { name: formatDay(date), exact: true }) }).getByRole('listitem')

const budgetWarnings = (page: Page) => page.getByRole('link').filter({ hasText: 'of the budget used' })

async function categoryIds(user: ApiUser): Promise<Record<string, string>> {
  const list: { id: string; name: string }[] = await (await user.get('/rest/v1/categories?select=id,name')).json()
  return Object.fromEntries(list.map(({ id, name }) => [name, id]))
}

interface Personal {
  id?: string
  version?: number
  amount: number
  on?: string
  category: string
  note?: string
  currency?: string
  method?: string
}
async function addPersonal(user: ApiUser, { id = randomUUID(), version, amount, on = today, category, note = '', currency = 'INR', method }: Personal) {
  const response = await user.rpc('save_personal_expense', {
    p_id: id, p_version: version, p_amount: amount, p_currency: currency, p_spent_on: on, p_category_id: category, p_description: note, p_payment_method: method,
  })
  expect(response.ok(), await response.text()).toBe(true)
  return id
}

test('add, change and delete a personal expense', async ({ page }) => {
  await createAccount(page, newUsername(), 'Asha')
  await expect(page.getByText(`Spent in ${formatMonth(month)}`)).toBeVisible()
  // Without groups there is nothing to choose, so the form opens at once.
  await page.getByRole('button', { name: 'Add expense' }).click()
  await saveButton(page).click()
  await expect(page.getByText('Enter an amount like 250 or 250.50')).toBeVisible()
  await page.getByLabel('Amount', { exact: true }).fill('1,250.50')
  // The category follows the note, until one is picked.
  await page.getByLabel('Note (optional)').fill('Uber')
  await expect(page.getByRole('button', { name: 'Category Transport' })).toBeVisible()
  await pickCategory(page, 'Groceries')
  await page.getByLabel('Note (optional)').fill('BigBasket pizza')
  await expect(page.getByRole('button', { name: 'Category Groceries' })).toBeVisible()
  await pick(page, 'Paid with', 'UPI')
  await saveButton(page).click()
  await expect(homeHeading(page)).toBeVisible()
  await expect(page.getByText('Expense added')).toBeVisible()
  await expect(page.getByText('₹1,250.50')).toBeVisible()

  await page.getByRole('link', { name: 'Personal' }).click()
  await expect(onDay(page, today)).toContainText('Groceries · UPI')
  await rows(page, 'BigBasket').getByRole('link').click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1250.50')
  await expect(page.getByRole('radio', { name: 'UPI' })).toBeChecked()
  await page.getByLabel('Amount', { exact: true }).fill('900')
  await page.getByLabel('Note (optional)').fill('')
  await saveButton(page).click()
  // Without a note, the category is the name.
  await expect(rows(page, '₹900.00')).toContainText('Groceries')
  await expect(page.getByText('BigBasket')).toHaveCount(0)

  await rows(page, '₹900.00').getByRole('link').click()
  await page.getByRole('button', { name: 'Delete expense' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText('No personal expenses yet')).toBeVisible()
})

test('a save survives a lost reply, and a change on another device is not overwritten', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const { Travel } = await categoryIds(asha)
  await openAs(page, asha, '/personal/new')
  let lost = false
  await page.route('**/rpc/save_personal_expense', async (route) => {
    if (lost) return route.continue()
    lost = true
    await route.fetch()
    await route.abort()
  })
  await page.getByLabel('Amount', { exact: true }).fill('100')
  await saveButton(page).click()
  await expect(page.getByText('The server cannot be reached.')).toBeVisible()
  await saveButton(page).click()
  await expect(rows(page, '₹100.00')).toHaveCount(1)

  await rows(page, '₹100.00').getByRole('link').click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('100')
  const id = new URL(page.url()).pathname.split('/').at(-1)!
  await addPersonal(asha, { id, version: 1, amount: 20_000, category: Travel! })
  // Coming back to the app loads the newer version behind the form.
  const refreshed = page.waitForResponse((response) => response.url().includes('/rest/v1/expenses') && response.ok())
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await refreshed
  await page.getByLabel('Amount', { exact: true }).fill('300')
  await saveButton(page).click()
  await expect(page.getByText('This expense was changed by someone else, or on another device')).toBeVisible()
  await page.getByRole('button', { name: 'Load the latest' }).click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('200')
  await page.getByLabel('Amount', { exact: true }).fill('300')
  await saveButton(page).click()
  await expect(rows(page, '₹300.00')).toContainText('Travel')
})

test('search and filters', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const { Travel, Shopping } = await categoryIds(asha)
  await addPersonal(asha, { amount: 10_000, category: Travel!, note: 'Bus to Goa', on: '2026-03-01' })
  await addPersonal(asha, { amount: 20_000, category: Travel!, note: 'Train to Goa', on: '2026-03-02' })
  await addPersonal(asha, { amount: 30_000, category: Shopping!, note: '100% cotton_shirt (2*)', on: '2026-03-03' })
  await openAs(page, asha, '/personal')
  await expect(rows(page, '₹')).toHaveCount(3)

  const search = page.getByRole('searchbox', { name: 'Search notes' })
  await search.fill('goa')
  await expect(rows(page, '₹')).toHaveCount(2)
  // Characters with a special meaning in a search are ordinary text here.
  for (const [text, count] of [['0%', 1], ['_', 1], ['(2*)', 1], ['%', 1], ['*', 1], ['.', 0], ['Bus%Goa', 0]] as const) {
    await search.fill(text)
    await expect(page).toHaveURL(new RegExp(`q=[^&]+`))
    await expect(count === 0 ? page.getByText('Nothing found') : rows(page, 'cotton')).toBeVisible()
    await expect(rows(page, '₹')).toHaveCount(count)
  }
  await search.fill('')
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await choose(page, 'In category', 'Travel')
  await expect(rows(page, '₹')).toHaveCount(2)
  await page.getByLabel('Lowest amount').fill('150')
  await expect(rows(page, '₹')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Filters (2)' })).toBeVisible()

  // The filters are still there after looking at an expense.
  await rows(page, 'Train').getByRole('link').click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('200')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByLabel('Lowest amount')).toHaveValue('150')
  await expect(rows(page, '₹')).toHaveCount(1)

  // Both ends count.
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(rows(page, '₹')).toHaveCount(3)
  await page.getByLabel('From', { exact: true }).fill('2026-03-02')
  await page.getByLabel('To', { exact: true }).fill('2026-03-02')
  await expect(rows(page, '₹')).toHaveCount(1)
  await page.getByLabel('Highest amount').fill('200')
  await expect(rows(page, 'Train')).toHaveCount(1)
  await page.getByLabel('Highest amount').fill('199.99')
  await expect(page.getByText('Nothing found')).toBeVisible()
  await page.getByLabel('Highest amount').fill('a lot')
  await expect(page.getByText('Enter an amount like 250')).toBeVisible()

  // Pressing "Personal" starts again.
  await page.getByRole('link', { name: 'Personal', exact: true }).click()
  await expect(rows(page, '₹')).toHaveCount(3)
  await expect(page.getByLabel('Highest amount')).toHaveValue('')
})

test('a long list comes in pages, with every expense once', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const { Travel } = await categoryIds(asha)
  // All on one day, where the order depends on when they were added.
  await Promise.all(Array.from({ length: 35 }, (_, index) => addPersonal(asha, { amount: 100, category: Travel!, note: `Taxi number ${index}.` })))
  await openAs(page, asha, '/personal')
  await expect(rows(page, 'Taxi')).toHaveCount(30)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(rows(page, 'Taxi')).toHaveCount(35)
  for (let index = 0; index < 35; index++) await expect(rows(page, `Taxi number ${index}.`)).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0)
})

test('own categories', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  await openAs(page, asha, '/personal/new')
  await page.getByLabel('Amount', { exact: true }).fill('500')
  await page.getByRole('button', { name: 'Category Other' }).click()
  await page.getByRole('button', { name: 'Edit list' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Your categories' })
  await dialog.getByLabel('Name').fill('travel')
  await dialog.getByRole('button', { name: 'Add category' }).click()
  await expect(dialog.getByText('You already have a category with this name')).toBeVisible()
  await dialog.getByLabel('Name').fill('Pets')
  await dialog.getByRole('button', { name: 'Paw' }).click()
  await dialog.getByRole('button', { name: 'Add category' }).click()
  await expect(dialog.getByRole('button', { name: 'Change Pets' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  // The new one is chosen.
  await saveButton(page).click()
  await expect(rows(page, '₹500.00')).toContainText('Pets')

  await page.getByRole('button', { name: 'Categories' }).click()
  await dialog.getByRole('button', { name: 'Change Pets' }).click()
  await dialog.getByLabel('Name').fill('Cats')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.getByRole('button', { name: 'Remove Cats' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Remove Cats' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()

  // The expense keeps it, also after a change. A new expense cannot get it.
  await rows(page, 'Cats').getByRole('link').click()
  await page.getByLabel('Amount', { exact: true }).fill('600')
  await saveButton(page).click()
  await expect(rows(page, '₹600.00')).toContainText('Cats')
  await page.goto('/personal/new')
  await page.getByRole('button', { name: 'Category Other' }).click()
  await expect(page.getByRole('button', { name: 'Travel', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cats' })).toHaveCount(0)
})

test('budgets warn at 80% and at 100%, and count the share in groups', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(bala, [asha])
  const { Travel, Shopping } = await categoryIds(asha)
  await addPersonal(asha, { amount: 79_999, category: Travel! })
  await addPersonal(asha, { amount: 500_000, category: Travel!, currency: 'USD' })
  await addPersonal(asha, { amount: 500_000, category: Travel!, on: lastMonth })

  await openAs(page, asha, '/personal?tab=budgets')
  for (const [scope, amount] of [['Travel', '1000'], ['All spending', '100000']]) {
    await page.getByRole('button', { name: 'Set a budget' }).click()
    await choose(page, 'For', scope!)
    await page.getByLabel('Limit for each month').fill(amount!)
    await saveButton(page).click()
    await expect(page.getByRole('heading', { name: scope })).toBeVisible()
  }
  await expect(page.getByRole('progressbar', { name: 'Travel: 80% of the budget used' })).toBeVisible()
  await expect(page.getByText('₹200.01 left')).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('₹799.99 of ₹1,00,000.00')).toBeVisible()
  await expect(budgetWarnings(page)).toHaveCount(0)

  // One paisa more is exactly 80%.
  await addPersonal(asha, { amount: 1, category: Travel! })
  await page.reload()
  await expect(budgetWarnings(page)).toHaveText('Travel80% of the budget used, ₹200.00 left')

  // Bala pays 400 for a taxi, and half of it is Asha's.
  const { Asha, Bala } = group.members
  const taxi = await bala.rpc('save_group_expense', {
    p_id: randomUUID(), p_group_id: group.id, p_description: 'Taxi', p_amount: 40_000, p_spent_on: today, p_category_id: Travel, p_split_method: 'equal',
    p_payers: [{ member_id: Bala, amount: 40_000 }], p_splits: [{ member_id: Asha, amount: 20_000 }, { member_id: Bala, amount: 20_000 }],
  })
  expect(taxi.ok()).toBe(true)
  await page.goto('/personal')
  await expect(budgetWarnings(page)).toHaveText('Travel100% of the budget used, nothing left')

  await page.getByRole('tab', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: 'Change budget: Travel' }).click()
  await page.getByLabel('Limit for each month').fill('900')
  await saveButton(page).click()
  await expect(page.getByText('₹100.00 over', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Remove budget: Travel' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Travel' })).toHaveCount(0)

  // Another category is not affected by any of this.
  await addPersonal(asha, { amount: 100, category: Shopping! })
  await page.goto('/personal')
  await expect(rows(page, '₹1.00')).toBeVisible()
  await expect(budgetWarnings(page)).toHaveCount(0)
})

test('a recurring expense creates every date once', async ({ page, browser, request }) => {
  const asha = await apiUser(request, 'Asha')
  // The message shows when the field loses the focus, just before the tap on Save counts. A correction in between would be saved.
  const tapHandled = () => page.evaluate(() => new Promise((done) => setTimeout(done, 100)))
  await openAs(page, asha, '/personal?tab=recurring')
  await page.getByRole('link', { name: 'Add recurring expense' }).click()
  await page.getByLabel('Amount', { exact: true }).fill('60')
  await page.getByLabel('Note (optional)').fill('Milk')
  await pick(page, 'Repeat', 'Every week')
  await page.getByLabel('Date', { exact: true }).fill('2001-01-01')
  await saveButton(page).click()
  await expect(page.getByText('A repeating expense can start at most a year ago')).toBeVisible()
  await tapHandled()
  await page.getByLabel('Date', { exact: true }).fill(daysAgo(15))
  await page.getByLabel('Last date (optional)').fill(daysAgo(16))
  await saveButton(page).click()
  await expect(page.getByText(`Choose a date from ${formatDate(daysAgo(15))}`)).toBeVisible()
  await tapHandled()
  await page.getByLabel('Last date (optional)').fill('')
  await saveButton(page).click()
  await expect(rows(page, 'Milk')).toContainText(`Every week · Next on ${formatDate(daysAgo(-6))}`)

  await page.getByRole('tab', { name: 'Expenses' }).click()
  await expect(rows(page, 'Milk')).toHaveCount(3)
  for (const count of [1, 8, 15]) await expect(onDay(page, daysAgo(count))).toContainText('Recurring')

  // Deleting one is final. Opening the app again, here and on another device, adds nothing.
  await onDay(page, daysAgo(8)).getByRole('link').click()
  await page.getByRole('button', { name: 'Delete expense' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(rows(page, 'Milk')).toHaveCount(2)
  const other = await (await browser.newContext()).newPage()
  const reloaded = page.waitForResponse('**/rpc/generate_recurring')
  await Promise.all([page.reload(), openAs(other, asha, '/personal')])
  expect(await (await reloaded).json()).toBe(0)
  await expect(rows(page, 'Milk')).toHaveCount(2)
  await expect(rows(other, 'Milk')).toHaveCount(2)
  await other.context().close()

  // A change counts from the next date on, and stopping keeps what is there.
  await page.getByRole('tab', { name: 'Recurring' }).click()
  await rows(page, /Milk.*Every week/).getByRole('link').click()
  await page.getByLabel('Amount', { exact: true }).fill('75')
  await saveButton(page).click()
  await expect(rows(page, /Milk.*Every week/)).toContainText('₹75.00')
  await rows(page, /Milk.*Every week/).getByRole('link').click()
  await page.getByRole('button', { name: 'Delete recurring expense' }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByText('Nothing repeats yet')).toBeVisible()
  await page.getByRole('tab', { name: 'Expenses' }).click()
  await expect(rows(page, /Milk.*₹60\.00/)).toHaveCount(2)
})

test('an app that stays open adds the expense of the next day', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  // A device whose clock says it is still yesterday.
  await page.clock.setFixedTime(new Date(Date.now() - 24 * 60 * 60 * 1000))
  await openAs(page, asha, '/personal/new')
  await page.getByLabel('Amount', { exact: true }).fill('70')
  await page.getByLabel('Date', { exact: true }).fill(daysAgo(7))
  await pickCategory(page, 'Travel')
  await pick(page, 'Repeat', 'Every week')
  await saveButton(page).click()
  await expect(rows(page, '₹70.00')).toHaveCount(1)

  await page.clock.setFixedTime(new Date())
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(rows(page, '₹70.00')).toHaveCount(2)
})

test('insights and the CSV file count personal expenses and the own share only', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(bala, [asha])
  const { Travel, Groceries } = await categoryIds(asha)
  await addPersonal(asha, { amount: 25_000, category: Groceries!, note: '=1+1, "rice"', on: month, method: 'cash' })
  await addPersonal(asha, { amount: 999, category: Travel!, currency: 'USD', on: month })
  await addPersonal(asha, { amount: 40_050, category: Travel!, on: lastMonth })
  const { Asha, Bala } = group.members
  const hotel = await bala.rpc('save_group_expense', {
    p_id: randomUUID(), p_group_id: group.id, p_description: 'Hotel', p_amount: 100_000, p_spent_on: month, p_category_id: Travel, p_split_method: 'exact',
    p_payers: [{ member_id: Bala, amount: 100_000 }], p_splits: [{ member_id: Asha, amount: 75_000 }, { member_id: Bala, amount: 25_000 }],
  })
  const paid = await asha.rpc('record_settlement', {
    p_id: randomUUID(), p_group_id: group.id, p_from_member_id: Asha, p_to_member_id: Bala, p_amount: 75_000, p_method: 'upi', p_settled_on: month,
  })
  expect([hotel.ok(), paid.ok()]).toEqual([true, true])

  await openAs(page, asha, '/insights')
  await expect(page.getByText('₹1,000.00', { exact: true }).first()).toBeVisible()
  const bars = page.getByRole('listitem').filter({ hasText: '%' })
  await expect(bars).toHaveText([/Travel\s*₹750\.00\s*75%/, /Groceries\s*₹250\.00\s*25%/])
  await page.getByText('Show as a table').click()
  await expect(page.getByRole('row', { name: formatMonth(month) })).toContainText('₹1,000.00')
  await expect(page.getByRole('row', { name: formatMonth(lastMonth) })).toContainText('₹400.50')
  await expect(page.getByRole('row')).toHaveCount(7)

  // Dollars are a view of their own, never added to rupees.
  await pick(page, 'Currency', 'USD')
  await expect(page.getByText('$9.99', { exact: true }).first()).toBeVisible()
  await pick(page, 'Currency', 'INR')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^splitmaar-\d{4}-\d\d-01-to-\d{4}-\d\d-\d\d\.csv$/)
  const lines = (await readFile(await file.path(), 'utf8')).split('\r\n')
  expect(lines[0]).toBe('\uFEFFDate,Note,Category,Group,Paid with,Currency,Total,Your share')
  expect(lines.slice(1).sort()).toEqual(
    ['', `${month},"'=1+1, ""rice""",Groceries,,Cash,INR,250,250`, `${month},,Travel,,,USD,9.99,9.99`, `${month},Hotel,Travel,Goa trip,,INR,1000,750`].sort(),
  )

  await page.getByRole('button', { name: 'Earlier month' }).click()
  await expect(page.getByText(formatMonth(lastMonth), { exact: true }).first()).toBeVisible()
  await expect(bars).toHaveText([/Travel\s*₹400\.50\s*100%/])
  await page.getByLabel('From', { exact: true }).fill('2001-01-01')
  await page.getByLabel('To', { exact: true }).fill('2001-01-31')
  await page.getByRole('button', { name: 'Download CSV' }).click()
  await expect(page.getByText('There is nothing to download between these dates.')).toBeVisible()
})

test('a large CSV file is complete', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const { Travel } = await categoryIds(asha)
  // Every week since 2000. The API hands out at most 1000 rows at a time.
  const rule = { user_id: asha.id, amount: 100, category_id: Travel, frequency: 'weekly', start_on: '2000-01-01', next_on: '2000-01-01' }
  expect((await asha.insert('recurring_expenses', rule)).ok()).toBe(true)
  const count: number = await (await asha.rpc('generate_recurring', { p_today: today })).json()
  expect(count).toBeGreaterThan(1300)

  await openAs(page, asha, '/insights')
  await page.getByLabel('From', { exact: true }).fill('2000-01-01')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download CSV' }).click()
  const dates = (await readFile(await (await download).path(), 'utf8')).trimEnd().split('\r\n').slice(1).map((line) => line.slice(0, 10))
  expect(dates).toHaveLength(count)
  expect(new Set(dates).size).toBe(count)
  expect(dates).toEqual([...dates].sort())
})

test('Home adds an expense to a group in a few seconds', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  await apiGroup(asha, [bala])
  await openAs(page, asha, '/')
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByRole('dialog').getByRole('link', { name: /Goa trip/ }).click()
  await page.getByLabel('Amount', { exact: true }).fill('500')
  await page.getByLabel('What was it for?').fill('Dinner')
  await saveButton(page).click()
  // Asha paid 500. Half of it is Bala's, and only the other half was spent.
  await expect(homeHeading(page)).toBeVisible()
  await expect(page.getByText('Spent in').locator('../..')).toContainText('₹250.00')
  await expect(page.getByRole('region', { name: 'With your friends' })).toContainText('You are owed₹250.00')
  await expect(page.getByRole('link', { name: /Goa trip.*You are owed/ })).toContainText('₹250.00')
})
