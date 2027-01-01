import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { type ApiUser, apiUser, homeHeading, openAs } from './helpers'

/** Every run sees the same day in the middle of a month. */
const TODAY = '2026-11-20'

async function add(user: ApiUser, category: string, rows: [on: string, rupees: number][]) {
  const [{ id }] = await (await user.get(`/rest/v1/categories?select=id&name=like.${encodeURIComponent(category)}*`)).json()
  const saved = await Promise.all(rows.map(([on, rupees]) =>
    user.rpc('save_personal_expense', { p_id: randomUUID(), p_amount: rupees * 100, p_currency: 'INR', p_spent_on: on, p_category_id: id, p_description: category })))
  expect(saved.map((response) => response.ok())).toEqual(rows.map(() => true))
  return id as string
}

test('the month ahead: bills, a forecast and what is left for each day', async ({ page, request }) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`))
  const asha = await apiUser(request, 'Asha')
  // The three months before: 10,000 of rent on the 1st, and 1,000 after the 20th.
  await add(asha, 'Rent', [['2026-08-01', 10_000], ['2026-09-01', 10_000], ['2026-10-01', 10_000], ['2026-11-01', 12_000]])
  const food = await add(asha, 'Food', [['2026-08-25', 1000], ['2026-09-25', 1000], ['2026-10-05', 500], ['2026-10-25', 1000], ['2026-11-10', 2000]])
  await asha.insert('budgets', { user_id: asha.id, amount: 2_000_000 })
  await asha.insert('recurring_expenses', { user_id: asha.id, amount: 60_000, description: 'Gym', category_id: food, frequency: 'monthly', start_on: '2026-11-25', next_on: '2026-11-25' })

  await openAs(page, asha, '/')
  // 14,000 so far, and the last ten days cost 1,000 in each month before.
  await expect(page.getByTestId('forecast')).toHaveText('About ₹15,000 likely by 30 Nov')
  // 20,000 - 14,000 - 600 for the gym, over 11 days.
  await expect(page.getByTestId('safe-per-day')).toHaveText('You can spend ₹490 a day until 30 Nov, and the bills are covered')
  const bills = page.getByRole('region', { name: 'Coming up' }).getByRole('listitem')
  await expect(bills).toHaveCount(1)
  await expect(bills).toContainText('Gym')
  await expect(bills).toContainText('Wed, 25 Nov')

  await page.goto('/insights')
  await expect(page.getByTestId('comparison')).toHaveText('₹3,500.00 more than at this point in Oct')
  await expect(page.getByRole('listitem').filter({ hasText: 'was ₹10,000.00' })).toContainText('₹2,000.00more')
  // The calendar: the most expensive day first, and then with the arrow keys.
  const day = (name: string) => page.getByRole('radio', { name, exact: true })
  await expect(day('1 Nov 2026, ₹12,000.00')).toBeChecked()
  await expect(page.getByText('Sun, 1 Nov, the most expensive day')).toBeVisible()
  await day('9 Nov 2026, ₹0.00').check()
  await page.keyboard.press('ArrowRight')
  await expect(day('10 Nov 2026, ₹2,000.00')).toBeChecked()
  await expect(page.getByText('Tue, 10 Nov')).toBeVisible()
  await page.getByRole('button', { name: 'Earlier month' }).click()
  await expect(page.getByTestId('comparison')).toHaveText('₹500.00 more than in Sept')
  await expect(page.getByTestId('forecast')).toHaveCount(0)
  await expect(day('1 Oct 2026, ₹10,000.00')).toBeChecked()

  // On the last day there is no "each day" and nothing left to guess.
  await page.clock.setFixedTime(new Date('2026-11-30T10:00:00'))
  await page.goto('/')
  await expect(page.getByTestId('safe-per-day')).toHaveText('You can spend ₹6,000 today')
  await expect(page.getByTestId('forecast')).toHaveCount(0)
})

test('keyboard shortcuts on a computer', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'a phone has no keyboard')
  const asha = await apiUser(request, 'Asha')
  await openAs(page, asha, '/')
  await expect(homeHeading(page)).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('p')
  await expect(page).toHaveURL(/\/personal$/)
  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox', { name: 'Search notes' })).toBeFocused()
  // Letters that are typed into a field are only text.
  await page.keyboard.type('gin')
  await expect(page.getByRole('searchbox', { name: 'Search notes' })).toHaveValue('gin')
  await expect(page).toHaveURL(/\/personal/)
  await page.getByRole('heading', { name: 'Personal', exact: true }).click()
  await page.keyboard.press('Shift+?')
  await expect(page.getByRole('dialog').getByText('Keyboard shortcuts')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Use shortcuts' }).uncheck()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('n')
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/personal\?/)

  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
  await page.getByRole('checkbox', { name: 'Use shortcuts' }).check()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('n')
  await expect(page).toHaveURL(/\/personal\/new$/)
  // Not in the middle of a form.
  await page.getByRole('heading', { name: 'Add personal expense' }).click()
  await page.keyboard.press('g')
  await page.keyboard.press('h')
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/personal\/new$/)
})
