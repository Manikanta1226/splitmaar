import { expect, test, type Page } from '@playwright/test'
import { apiGroup, apiUser, openAs, spend } from './helpers'

const dialog = (page: Page) => page.getByRole('dialog')

test('one balance with a friend for all groups, settled at once', async ({ page, request, context, isMobile }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  await bala.update({ upi_id: 'bala@okaxis' })
  const [trip, flat, abroad] = [await apiGroup(asha, [bala], ['Ravi']), await apiGroup(asha, [bala]), await apiGroup(asha, [bala], [], 'USD')]
  await asha.rpc('update_group', { p_group_id: flat.id, p_name: 'Flat 402' })
  await asha.rpc('update_group', { p_group_id: abroad.id, p_name: 'Boston' })
  // Asha owes 500 in one group and gets 200 back in the other. The dollars stay on their own.
  await spend(bala, trip, 'Bala', { Asha: 50_000, Bala: 50_000 })
  await spend(asha, flat, 'Asha', { Asha: 20_000, Bala: 20_000 })
  await spend(asha, abroad, 'Asha', { Asha: 1000, Bala: 1000 })

  await openAs(page, asha, '/groups')
  await page.getByRole('link', { name: 'Friends', exact: true }).first().click()
  const row = page.getByRole('listitem').filter({ hasText: 'Bala' })
  await expect(row).toContainText('3 groups together')
  await expect(row).toContainText('You owe₹300.00')
  await expect(row).toContainText('Owes you$10.00')
  await expect(page.getByRole('listitem').filter({ hasText: 'Ravi' })).toContainText('Guest in Goa trip')
  await row.getByRole('link').click()

  await expect(page.getByText('You owe Bala')).toBeVisible()
  await page.getByRole('button', { name: 'Settle up' }).click()
  await expect(dialog(page).getByText('₹300.00', { exact: true }).first()).toBeVisible()
  await expect(dialog(page).getByRole('listitem').filter({ hasText: 'Goa trip' })).toContainText('You owe₹500.00')
  await expect(dialog(page).getByRole('listitem').filter({ hasText: 'Flat 402' })).toContainText('Bala owes you₹200.00')
  if (isMobile) await dialog(page).getByRole('button', { name: 'Show QR code' }).click()
  await expect(dialog(page).getByRole('img', { name: 'QR code to pay Bala ₹300.00' })).toBeVisible()
  if (isMobile) {
    // To the UPI app and back. The question waits, also when the phone closed Splitmaar.
    await context.grantPermissions(['clipboard-write'])
    await dialog(page).getByRole('button', { name: 'Copy UPI ID' }).click()
    await expect(dialog(page).getByRole('heading', { name: 'Pay Bala ₹300.00' })).toBeVisible()
    await page.reload()
    await expect(dialog(page).getByText('Did the payment go through?')).toBeVisible()
    await expect(dialog(page).getByText('bala@okaxis')).toBeVisible()
    await dialog(page).getByRole('button', { name: 'No', exact: true }).click()
    await expect(dialog(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Settle up' }).click()
  }

  // The reply gets lost, and pressing again records nothing twice.
  let sent = 0
  await page.route('**/rpc/record_settlements', async (route) => {
    const response = await route.fetch()
    return ++sent === 1 ? route.abort() : route.fulfill({ response })
  })
  await dialog(page).getByRole('button', { name: 'Record payment' }).click()
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Record payment' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText('You owe Bala')).toHaveCount(0)
  await expect(page.getByText('$10.00').first()).toBeVisible()

  for (const { id } of [trip, flat]) {
    expect(await (await asha.get(`/rest/v1/settlements?group_id=eq.${id}&select=amount`)).json()).toHaveLength(1)
    const balances: { balance: number }[] = await (await asha.rpc('group_balances', { p_group_id: id })).json()
    expect(balances.map((member) => member.balance)).toEqual(balances.map(() => 0))
  }
  expect(await (await asha.get(`/rest/v1/settlements?group_id=eq.${abroad.id}&select=amount`)).json()).toHaveLength(0)
})

test('splitting with one person starts with a name, and the link gives them their place', async ({ page, browser, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha Rao'), await apiUser(request, 'Balakrishnan')]
  await openAs(page, asha, '/friends')
  await expect(page.getByText('No friends yet')).toBeVisible()
  await page.getByRole('button', { name: 'Split with one person' }).click()
  await dialog(page).getByLabel('Their name').fill('Bala')
  await dialog(page).getByRole('button', { name: 'Start' }).click()
  const link = new URL(await page.getByLabel('Invite link').inputValue())
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Asha & Bala', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByLabel('Amount', { exact: true }).fill('80')
  await page.getByLabel('What was it for?').fill('Tea')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: 'Tea' })).toContainText('You lent₹40.00')

  const other = await (await browser.newContext()).newPage()
  await openAs(other, bala, link.pathname)
  await other.getByRole('button', { name: /^Join/ }).click()
  await other.waitForURL('**/groups/*')
  await other.goto('/friends')
  await expect(other.getByRole('listitem').filter({ hasText: 'Asha Rao' })).toContainText('You owe₹40.00')
  await other.context().close()
})

test('asking for money: a message, a code to pay, and a note in the app', async ({ page, browser, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala Rao')]
  await asha.update({ upi_id: 'asha@okaxis' })
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Asha: 25_000, 'Bala Rao': 25_000 })
  await openAs(page, asha, `/groups/${group.id}?tab=balances`)
  await page.getByRole('button', { name: 'Ask Bala Rao for ₹250.00' }).click()
  await expect(dialog(page).getByRole('img', { name: 'QR code to pay you ₹250.00' })).toBeVisible()
  const message = dialog(page).getByLabel('Message')
  await expect(message).toHaveValue('Hi Bala! For “Goa trip”, you owe me *₹250.00*.\nYou can pay me by UPI: asha@okaxis\nSent from Splitmaar')
  await message.fill('Lunch money please')
  await expect(dialog(page).getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/?text=Lunch%20money%20please')
  await dialog(page).getByRole('button', { name: 'Remind in the app' }).click()
  await expect(page.getByText('Bala Rao sees it in Splitmaar')).toBeVisible()
  // One reminder is enough for a while.
  await page.getByRole('button', { name: 'Ask Bala Rao for ₹250.00' }).click()
  await expect(message).toHaveValue(/^Hi Bala!/)
  await dialog(page).getByRole('button', { name: 'Remind in the app' }).click()
  await expect(dialog(page).getByRole('alert')).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await openAs(other, bala, '/notifications')
  await expect(other.getByText('Asha asked you to settle up')).toBeVisible()
  await other.context().close()
})

test('someone without a common group is not shown', async ({ page, request }) => {
  const [asha, chitra] = [await apiUser(request, 'Asha'), await apiUser(request, 'Chitra')]
  await openAs(page, asha, `/friends/${chitra.id}`)
  await expect(page.getByText('You share no group with this person any more.')).toBeVisible()
  await expect(page.getByText('Chitra')).toHaveCount(0)
})
