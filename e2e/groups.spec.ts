import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { apiGroup, apiUser, createAccount, emailFor, enterCode, finishAccount, newUsername, openAs, pick, readCode, requestCode, saveButton } from './helpers'

const share = (page: Page, name: string) => page.getByTestId(`share-${name}`)

test('two people share a group, from the invite to the activity feed', async ({ page, browser }) => {
  await createAccount(page, newUsername(), 'Asha')
  await page.getByRole('link', { name: 'Split with friends' }).click()
  await expect(page.getByText('No groups yet')).toBeVisible()
  await page.getByRole('button', { name: 'New group' }).click()
  await page.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByText('Enter a name')).toBeVisible()
  await page.getByLabel('Group name').fill('Goa trip')
  await page.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('heading', { name: 'Goa trip' })).toBeVisible()
  await expect(page.getByText('You are the only one here')).toBeVisible()

  await page.getByRole('button', { name: 'Invite people' }).first().click()
  const link = await page.getByLabel('Invite link').inputValue()
  expect(link).toMatch(/\/join\/[A-Z2-9]{10}$/)
  await expect(page.getByRole('img', { name: 'QR code to join' })).toBeVisible()

  // Bala has no account yet. The invite must survive creating one.
  const other = await (await browser.newContext()).newPage()
  const bala = newUsername()
  await other.goto(link)
  await expect(other.getByText('You are invited to a group')).toBeVisible()
  await other.getByRole('link', { name: 'Create account' }).click()
  await requestCode(other, emailFor(bala))
  await enterCode(other, await readCode(other.request, emailFor(bala)))
  await finishAccount(other, bala, 'Bala')
  await expect(other.getByRole('heading', { name: 'Goa trip' })).toBeVisible()
  await expect(other.getByText('1 person')).toBeVisible()
  await other.getByRole('button', { name: 'Join group' }).click()
  await expect(other.getByText('No expenses yet')).toBeVisible()

  await other.getByRole('button', { name: 'Add expense' }).click()
  await other.getByLabel('Amount', { exact: true }).fill('1,234.55')
  await other.getByLabel('What was it for?').fill('Dinner')
  // The odd paisa goes to the smaller member id, which is random here.
  await expect(share(other, 'You')).toHaveText(/₹617\.2[78]/)
  await expect(share(other, 'Asha')).toHaveText(/₹617\.2[78]/)
  await saveButton(other).click()
  await expect(other.getByText('You paid ₹1,234.55')).toBeVisible()

  await page.goto('/groups')
  await page.getByRole('link', { name: /Goa trip/ }).click()
  await expect(page.getByText('Bala paid ₹1,234.55')).toBeVisible()
  await page.getByRole('link', { name: 'Dinner' }).click()
  await expect(page.getByText('Split equally')).toBeVisible()
  await page.getByLabel('Add a comment').fill('Was this with drinks?')
  await page.getByRole('button', { name: 'Send comment' }).click()
  await expect(page.getByText('Was this with drinks?')).toBeVisible()

  // Any member may edit, and the feed shows it.
  await page.getByRole('link', { name: 'Edit expense' }).click()
  await page.getByLabel('Amount', { exact: true }).fill('1500')
  await saveButton(page).click()
  await expect(page.getByText('₹1,500.00').first()).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('tab', { name: 'Activity' }).click()
  await expect(page.getByText('You edited “Dinner”: amount from ₹1,234.55 to ₹1,500.00, who paid, the split')).toBeVisible()
  await expect(page.getByText('You commented on “Dinner”')).toBeVisible()
  await expect(page.getByText('Bala joined')).toBeVisible()

  // Going back from an expense returns to the same tab.
  await page.getByText(/You edited/).click()
  await page.getByRole('button', { name: 'Delete expense' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('You deleted “Dinner” (₹1,500.00)')).toBeVisible()
  await page.getByRole('tab', { name: 'Expenses' }).click()
  await expect(page.getByText('No expenses yet')).toBeVisible()
  await other.context().close()
})

test('a simple equal expense needs only an amount and a name', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala', 'Ravi'])
  await openAs(page, asha, `/groups/${group.id}`)
  await expect(page.getByText('No expenses yet')).toBeVisible()

  await page.getByRole('button', { name: 'Add expense' }).click()
  // The cursor is already in the amount field, and Enter saves.
  await expect(page.getByLabel('Amount', { exact: true })).toBeFocused()
  await page.keyboard.type('100')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Taxi')
  await page.keyboard.press('Enter')
  await expect(page.getByText('You paid ₹100.00')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Taxi' })).toContainText(/You lent₹66\.6[67]/)
})

test('every split method, and several payers', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala', 'Ravi'])
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await page.getByLabel('Amount', { exact: true }).fill('100')
  await page.getByLabel('What was it for?').fill('Dinner')

  const part = (name: string) => page.getByRole('textbox', { name, exact: true })
  await page.getByRole('checkbox', { name: 'Ravi' }).uncheck()
  await expect(share(page, 'Bala')).toHaveText('₹50.00')
  await expect(share(page, 'Ravi')).toHaveText('₹0.00')

  await pick(page, 'How to split', 'Amounts')
  await part('You').fill('60')
  await part('Bala').fill('25.50')
  await expect(page.getByText('₹14.50 left to assign')).toBeVisible()
  await expect(saveButton(page)).toBeDisabled()
  await part('Ravi').fill('14.50')
  await expect(saveButton(page)).toBeEnabled()

  await pick(page, 'How to split', 'Percent')
  await part('You').fill('33.33')
  await expect(page.getByText('66.67% left to assign')).toBeVisible()
  await part('Ravi').fill('66.67')
  await expect(share(page, 'Ravi')).toHaveText('₹66.67')

  await pick(page, 'How to split', 'Shares')
  // Starts with one share for everyone who was ticked before.
  await expect(share(page, 'Bala')).toHaveText('₹50.00')
  await part('Bala').fill('3')
  await expect(share(page, 'Bala')).toHaveText('₹75.00')

  await pick(page, 'How to split', 'Items')
  await page.getByRole('textbox', { name: 'Item 1' }).fill('Thali')
  await page.getByLabel('Price').fill('60')
  await expect(page.getByText('Add the items on the bill and choose who had them')).toBeVisible()
  await page.getByRole('group', { name: 'Who had item 1' }).getByRole('checkbox', { name: 'You' }).check()
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByRole('textbox', { name: 'Item 2' }).fill('Tea')
  await page.getByLabel('Price').nth(1).fill('20')
  await expect(page.getByText('₹20.00 left to assign: choose who had each item')).toBeVisible()
  await page.getByRole('group', { name: 'Who had item 2' }).getByRole('checkbox', { name: 'Bala' }).check()
  await expect(page.getByText('Tax, tip and other charges: ₹20.00')).toBeVisible()
  await expect(share(page, 'You')).toHaveText('₹75.00')

  await page.getByRole('checkbox', { name: 'Several people paid' }).check()
  await expect(page.getByText('Enter who paid what')).toBeVisible()
  await page.getByLabel('Paid by You').fill('40')
  await expect(page.getByText('₹60.00 left to assign')).toBeVisible()
  await page.getByLabel('Paid by Ravi').fill('60')
  await saveButton(page).click()
  await expect(page.getByText('2 people paid ₹100.00')).toBeVisible()

  await page.getByRole('link', { name: 'Dinner' }).click()
  await expect(page.getByText('Split by items on the bill')).toBeVisible()
  await expect(page.getByText('Tax, tip and other charges')).toBeVisible()

  // The form opens with everything as it was.
  await page.getByRole('link', { name: 'Edit expense' }).click()
  await expect(page.getByRole('textbox', { name: 'Item 2' })).toHaveValue('Tea')
  await expect(page.getByLabel('Paid by Ravi')).toHaveValue('60')
  await expect(share(page, 'You')).toHaveText('₹75.00')
})

test('a receipt photo is made small, shown and removed', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [])
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await page.getByLabel('Amount', { exact: true }).fill('100')
  await page.getByLabel('What was it for?').fill('Dinner')

  // A photo of about 5 MB must be under 300 KB when it leaves the device.
  const photo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 1200
    const context = canvas.getContext('2d')!
    const image = context.createImageData(1600, 1200)
    for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : Math.random() * 256
    context.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.getByLabel('Choose a receipt photo').setInputFiles({ name: 'bill.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
  await expect(page.getByRole('img', { name: 'Receipt' })).toBeVisible()
  await saveButton(page).click()
  // Random dots are the hardest image to make small. A real photo takes about half a second.
  await expect(page.getByText('You paid ₹100.00')).toBeVisible({ timeout: 20_000 })
  const receiptPath = async (): Promise<string | null> =>
    (await (await asha.get(`/rest/v1/expenses?group_id=eq.${group.id}&select=receipt_path`)).json())[0].receipt_path
  const stored = await asha.get(`/storage/v1/object/authenticated/receipts/${await receiptPath()}`)
  expect(stored.ok()).toBe(true)
  expect((await stored.body()).length).toBeLessThan(307_200)

  await page.getByRole('link', { name: 'Dinner' }).click()
  const receipt = page.getByRole('img', { name: 'Receipt, open in full size' })
  await expect(receipt).toBeVisible()
  await expect.poll(() => receipt.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)

  await page.getByRole('link', { name: 'Edit expense' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await saveButton(page).click()
  await expect(page.getByRole('heading', { name: 'Dinner' })).toBeVisible()
  await expect(receipt).toHaveCount(0)
  expect(await receiptPath()).toBeNull()
})

test('saving again after a lost reply does not add the expense twice', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [])
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)

  // The first request reaches the server, but its answer never comes back.
  let lost = false
  await page.route('**/rpc/save_group_expense', async (route) => {
    if (lost) return route.continue()
    lost = true
    await route.fetch()
    await route.abort()
  })
  await page.getByLabel('Amount', { exact: true }).fill('250')
  await page.getByLabel('What was it for?').fill('Taxi')
  await saveButton(page).click()
  await expect(page.getByText('The server cannot be reached.')).toBeVisible()
  await saveButton(page).click()
  await expect(page.getByText('You paid ₹250.00')).toHaveCount(1)
  const saved = await (await asha.get(`/rest/v1/expenses?group_id=eq.${group.id}&select=version`)).json()
  expect(saved).toEqual([{ version: 1 }])
})

test('two people editing at once get a clear message, and nothing is overwritten', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const id = randomUUID()
  const save = (amount: number, version?: number) =>
    bala.rpc('save_group_expense', {
      p_id: id, p_group_id: group.id, p_version: version, p_description: 'Hotel', p_amount: amount, p_spent_on: '2026-12-01', p_category_id: category.id,
      p_split_method: 'exact', p_payers: [{ member_id: group.members.Bala, amount }], p_splits: [{ member_id: group.members.Bala, amount }],
    })
  expect((await save(100_000)).ok()).toBe(true)

  await openAs(page, asha, `/groups/${group.id}/expenses/${id}/edit`)
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1000')
  expect((await save(200_000, 1)).ok()).toBe(true)

  // Coming back to the app refreshes data in the background. The form must still know
  // that it started from the older version.
  const refreshed = page.waitForResponse((response) => response.url().includes('/rest/v1/expenses') && response.ok())
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await refreshed
  await page.getByLabel('What was it for?').fill('Hotel in Goa')
  await saveButton(page).click()
  await expect(page.getByText('This expense was changed by someone else, or on another device, while you had it open.')).toBeVisible()

  await page.getByRole('button', { name: 'Load the latest' }).click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('2000')
  await page.getByLabel('What was it for?').fill('Hotel in Goa')
  await saveButton(page).click()
  await expect(page.getByRole('heading', { name: 'Hotel in Goa' })).toBeVisible()
  await expect(page.getByText('₹2,000.00').first()).toBeVisible()
})

test('a guest is added, shares an expense and is taken over by a real person', async ({ page, browser, request }) => {
  const [asha, ravi] = [await apiUser(request, 'Asha'), await apiUser(request, 'Ravi Kumar')]
  const group = await apiGroup(asha, [])
  await openAs(page, asha, `/groups/${group.id}/settings`)
  await page.getByLabel('Name of a guest').fill('Ravi')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Guest without an account')).toBeVisible()

  await page.goto(`/groups/${group.id}/expenses/new`)
  await page.getByLabel('Amount', { exact: true }).fill('80')
  await page.getByLabel('What was it for?').fill('Tea')
  await pick(page, 'Who paid', 'Ravi')
  await saveButton(page).click()
  await expect(page.getByText('Ravi paid ₹80.00')).toBeVisible()

  await page.getByRole('link', { name: 'Members and settings' }).click()
  await page.getByRole('button', { name: 'Invite Ravi to take over this guest' }).click()
  const link = await page.getByLabel('Invite link').inputValue()

  const other = await (await browser.newContext()).newPage()
  await openAs(other, ravi, new URL(link).pathname)
  await expect(other.getByText('You were added as the guest “Ravi”.')).toBeVisible()
  await other.getByRole('button', { name: 'Join group' }).click()
  await expect(other.getByText('You paid ₹80.00')).toBeVisible()

  // The link worked once. The owner now sees the real name on the old expense.
  await other.goto(link)
  await expect(other.getByText('This invite does not work')).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  await expect(page.getByText('Ravi Kumar paid ₹80.00')).toBeVisible()

  // Neither of them can leave or be removed while money is owed.
  await page.getByRole('link', { name: 'Members and settings' }).click()
  await page.getByRole('button', { name: 'Remove Ravi Kumar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('This balance is not zero yet. Settle up first.')).toBeVisible()
  await other.context().close()
})

test('roles, archiving, stopping invites and leaving', async ({ page, browser, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  const other = await (await browser.newContext()).newPage()
  await openAs(other, bala, `/groups/${group.id}/settings`)
  await expect(other.getByText('Only the owner can change these')).toBeVisible()
  await expect(other.getByRole('button', { name: /^Remove / })).toHaveCount(0)

  // Bala's old link still works until somebody stops all links.
  await other.getByRole('button', { name: 'Invite people' }).click()
  const link = await other.getByLabel('Invite link').inputValue()
  await openAs(page, asha, `/groups/${group.id}/settings`)
  await page.getByRole('button', { name: 'Invite people' }).click()
  await page.getByRole('button', { name: 'Stop all links' }).click()
  await expect(page.getByText('All invite links of this group have stopped working')).toBeVisible()
  await other.goto(link)
  await expect(other.getByText('This invite does not work')).toBeVisible()

  await page.getByRole('button', { name: 'Edit details' }).click()
  await page.getByLabel('Group name').fill('Goa 2026')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Goa 2026' })).toBeVisible()
  await page.getByRole('button', { name: 'Archive group' }).click()
  await expect(page.getByRole('button', { name: 'Bring back from archive' })).toBeVisible()

  await other.goto('/groups')
  await expect(other.getByRole('heading', { name: 'Archived' })).toBeVisible()
  await other.getByRole('link', { name: /Goa 2026/ }).click()
  await expect(other.getByText('This group is archived.')).toBeVisible()
  await expect(other.getByRole('button', { name: /Settle up|Invite people|Record/ })).toHaveCount(0)
  // The button in the navigation does not lead to the form of an archived group.
  await other.getByRole('button', { name: 'Add expense' }).click()
  await expect(other).toHaveURL(/\/personal\/new$/)

  // Asha leaves, so Bala becomes the owner. When Bala leaves too, the group is gone.
  await page.getByRole('button', { name: 'Leave group' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByText('No groups yet')).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  await expect(page.getByText('Group not found')).toBeVisible()
  await other.goto(`/groups/${group.id}/settings`)
  await other.getByRole('button', { name: 'Bring back from archive' }).click()
  await expect(other.getByRole('button', { name: 'Archive group' })).toBeVisible()
  await other.getByRole('button', { name: 'Leave group' }).click()
  await expect(other.getByText('all its expenses will be deleted')).toBeVisible()
  await other.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
  await expect(other.getByText('No groups yet')).toBeVisible()
  await other.context().close()
})

test('a long list loads in pages, newest first, with nothing missing or repeated', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [])
  const [category] = await (await asha.get('/rest/v1/categories?select=id&limit=1')).json()
  const row = [{ member_id: group.members.Asha, amount: 100 }]
  // 40 expenses on two dates, so the page break falls inside one day.
  for (let number = 1; number <= 40; number++) {
    const response = await asha.rpc('save_group_expense', {
      p_id: randomUUID(), p_group_id: group.id, p_description: `Snack ${number}`, p_amount: 100, p_spent_on: number <= 5 ? '2026-12-02' : '2026-12-01',
      p_category_id: category.id, p_split_method: 'equal', p_payers: row, p_splits: row,
    })
    expect(response.ok()).toBe(true)
  }
  const expected = [...Array.from({ length: 5 }, (_, i) => 5 - i), ...Array.from({ length: 35 }, (_, i) => 40 - i)].map((number) => `Snack ${number}`)

  await openAs(page, asha, `/groups/${group.id}`)
  const titles = page.locator('li .title', { hasText: /^Snack/ })
  await expect(titles).toHaveText(expected.slice(0, 30))
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(titles).toHaveText(expected)
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0)
})
