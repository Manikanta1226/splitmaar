import { expect, test, type Page } from '@playwright/test'
import { apiUser, openAs } from './helpers'

const LINES = `Date,Description,Category,Cost,Currency,Asha Verma,Bala,Chitra

2025-11-01,Hotel,Hotel,12000.00,INR,8000.00,-4000.00,-4000.00
2025-11-02,"Dinner, at the shack",Dining out,1500.50,INR,-500.17,1000.33,-500.16
2025-11-05,Bala paid Asha,Payment,2000.00,INR,-2000.00,2000.00,0.00
2025-11-06,Museum,Entertainment - Other,45.00,USD,30.00,-15.00,-15.00
2025-11-06,Broken,General,abc,INR,30.00,-15.00,-15.00
2025-11-07,Noodles,Dining out,900.00,THB,600.00,-300.00,-300.00

2026-12-31,Total balance, , ,INR,5499.83,-999.67,-4500.16
`
const choose = (page: Page, name: string, content: string) =>
  page.getByLabel('Choose the file from Splitwise').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(content) })

test('a group moves over from Splitwise with the same balances', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  await openAs(page, asha, '/groups')
  await page.getByRole('link', { name: 'Bring a group from Splitwise' }).click()

  await choose(page, 'notes.csv', 'a,b\n1,2')
  await expect(page.getByText('This is not a file from Splitwise.')).toBeVisible()
  await choose(page, 'noodles.csv', LINES.split('\n').filter((line) => !/INR|USD/.test(line)).join('\n'))
  await expect(page.getByText('There is nothing in this file that can be added.')).toBeVisible()

  await choose(page, 'goa-trip_2026-12-31_export.csv', LINES)
  // The first name is enough to know who the user is.
  await expect(page.getByRole('radio', { name: 'Asha Verma' })).toBeChecked()
  await expect(page.getByLabel('Name of the group')).toHaveValue('Goa trip')
  await expect(page.getByText('2 expenses and 1 payment, 1 Nov 2025 to 5 Nov 2025')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Bala' }).first()).toContainText('Owes ₹999.67')
  await expect(page.getByText('Left out: THB (1 entry)')).toBeVisible()
  await expect(page.getByText('1 line could not be read and is left out: line 7')).toBeVisible()

  // The connection fails in the middle. Going on adds the rest, and nothing twice.
  let calls = 0
  await page.route('**/rpc/import_records', async (route) => {
    const response = await route.fetch()
    return ++calls === 1 ? route.abort() : route.fulfill({ response })
  })
  await page.getByRole('button', { name: 'Add it to Splitmaar' }).click()
  await expect(page.getByText('Nothing is added twice when you go on.')).toBeVisible()
  await expect(page.getByLabel('Name of the group')).toBeDisabled()
  await page.getByRole('button', { name: 'Go on' }).click()
  await expect(page.getByText('4 entries added.')).toBeVisible()
  await expect(page).toHaveURL(/\/groups$/)
  await expect(page.getByRole('link', { name: /Goa trip \(USD\)/ })).toContainText('You are owed$30.00')
  const trip = page.getByRole('link', { name: /^Goa trip \d/ })
  await expect(trip).toContainText('You are owed₹5,499.83')
  await trip.click()

  await expect(page.getByRole('link', { name: 'Dinner, at the shack' })).toContainText('Bala paid ₹1,500.50')
  await expect(page.getByRole('link', { name: 'Hotel' })).toHaveCount(1)
  await page.getByRole('tab', { name: 'Balances' }).click()
  await expect(page.getByTestId('balance-Bala')).toContainText('Owes ₹999.67')
  await expect(page.getByTestId('balance-Chitra')).toContainText('Owes ₹4,500.16')
  await expect(page.getByText('Bala paid you ₹2,000.00')).toBeVisible()
})
