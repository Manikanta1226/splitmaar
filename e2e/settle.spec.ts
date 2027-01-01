import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { encode } from 'uqr'
import { apiGroup, apiUser, choose, openAs, pick, spend } from './helpers'

/** The words and the amount are on two lines. */
const expectBalance = (page: Page, text: string) => expect(page.getByTestId('my-balance')).toHaveText(text, { useInnerText: true })
const balanceOf = (page: Page, name: string) => page.getByTestId(`balance-${name}`)
const dialog = (page: Page) => page.getByRole('dialog')

test('two people join a group, add an expense, settle up and reach zero', async ({ page, browser, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  await openAs(page, asha, '/groups')
  await page.getByRole('button', { name: 'New group' }).click()
  await page.getByLabel('Group name').fill('Goa trip')
  await page.getByRole('button', { name: 'Create group' }).click()
  await page.getByRole('button', { name: 'Invite people' }).first().click()
  const link = new URL(await page.getByLabel('Invite link').inputValue())

  const other = await (await browser.newContext()).newPage()
  await openAs(other, bala, link.pathname)
  await other.getByRole('button', { name: 'Join group' }).click()
  await other.waitForURL('**/groups/*')
  const groupPath = new URL(other.url()).pathname

  await page.goto(`${groupPath}/expenses/new`)
  await page.getByLabel('Amount', { exact: true }).fill('1500')
  await page.getByLabel('What was it for?').fill('Hotel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('tab', { name: 'Balances' }).click()
  await expectBalance(page, 'You are owed ₹750.00')

  await other.goto('/groups')
  await expect(other.getByRole('link', { name: /Goa trip/ })).toContainText('You owe ₹750.00', { useInnerText: true })
  await other.getByRole('link', { name: /Goa trip/ }).click()
  await other.getByRole('tab', { name: 'Balances' }).click()
  await expect(other.getByText('You pay Asha')).toBeVisible()
  await expect(balanceOf(other, 'Asha')).toContainText('Is owed ₹750.00')

  // Bala owes money, so she cannot leave yet.
  await other.getByRole('link', { name: 'Members and settings' }).click()
  await other.getByRole('button', { name: 'Leave group' }).click()
  await dialog(other).getByRole('button', { name: 'Leave' }).click()
  await expect(other.getByText('This balance is not zero yet. Settle up first.')).toBeVisible()

  await other.goto(`${groupPath}?tab=balances`)
  await other.getByRole('button', { name: /^Settle up: / }).click()
  await expect(other.getByLabel('Amount', { exact: true })).toHaveValue('750')
  await other.getByRole('button', { name: 'Record payment' }).click()
  await expectBalance(other, 'You are settled up')
  await expect(other.getByText('Everyone is settled up.')).toBeVisible()
  await expect(other.getByText('You paid Asha ₹750.00')).toBeVisible()

  await page.goto('/groups')
  await expect(page.getByRole('link', { name: /Goa trip/ })).toContainText('Settled up')
  await expect(page.getByText('You are settled up in every group.')).toBeVisible()
  await page.goto(`${groupPath}?tab=activity`)
  await page.getByText('Bala paid you ₹750.00 in cash').click()
  await expectBalance(page, 'You are settled up')

  await other.getByRole('link', { name: 'Members and settings' }).click()
  await other.getByRole('button', { name: 'Leave group' }).click()
  await dialog(other).getByRole('button', { name: 'Leave' }).click()
  await expect(other.getByText('No groups yet')).toBeVisible()
  await other.context().close()
})

test('partial payments, payments of others, deleting one, and too much', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala], ['Ravi'])
  await spend(asha, group, 'Asha', { Asha: 10_000, Bala: 10_000, Ravi: 10_000 })
  await openAs(page, bala, `/groups/${group.id}?tab=balances`)
  await expectBalance(page, 'You owe ₹100.00')

  await page.getByRole('button', { name: /^Settle up: / }).click()
  await page.getByLabel('Amount', { exact: true }).fill('0')
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Enter an amount like 250 or 250.50')).toBeVisible()
  await page.getByLabel('Amount', { exact: true }).fill('40.50')
  await pick(page, 'How', 'Bank transfer')
  await page.getByLabel('Note (optional)').fill('first half')
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expectBalance(page, 'You owe ₹59.50')
  await expect(page.getByText(/Bank transfer · .* · first half/)).toBeVisible()

  // A guest has no account, so somebody else writes the payment down.
  await page.getByRole('button', { name: 'Record: Ravi to Asha, ₹100.00' }).click()
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(balanceOf(page, 'Ravi')).toContainText('Settled up')
  await expectBalance(page, 'You owe ₹59.50')

  await page.getByRole('button', { name: 'Delete payment of ₹40.50 from You to Asha' }).click()
  await dialog(page).getByRole('button', { name: 'Delete' }).click()
  await expectBalance(page, 'You owe ₹100.00')
  await expect(page.getByText('You paid Asha ₹40.50')).toHaveCount(0)

  // More than is owed is allowed, because people round up, but it is pointed out first.
  await page.getByRole('button', { name: 'Record a payment' }).click()
  await page.getByLabel('Amount', { exact: true }).fill('120')
  await expect(page.getByText('More than what is open between them (₹100.00). Is it already recorded?')).toBeVisible()
  // Picking the other person turns the payment around.
  await choose(page, 'Who paid', 'Asha')
  await expect(page.getByText('More than what is open between them (₹0.00).')).toBeVisible()
  await choose(page, 'Who paid', 'You')
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expectBalance(page, 'You are owed ₹20.00')

  await page.getByRole('tab', { name: 'Activity' }).click()
  await expect(page.getByText('You recorded that Ravi paid Asha ₹100.00 in cash')).toBeVisible()
  await expect(page.getByText('You deleted a payment of ₹40.50 from you to Asha')).toBeVisible()
})

test('any member can switch "Simplify debts", and nobody pays in circles', async ({ page, request }) => {
  const [asha, bala, chitra] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala'), await apiUser(request, 'Chitra')]
  const group = await apiGroup(asha, [bala, chitra])
  // Asha owes Bala, and Bala owes Chitra the same.
  await spend(asha, group, 'Bala', { Asha: 10_000 })
  await spend(asha, group, 'Chitra', { Bala: 10_000 })
  await openAs(page, bala, `/groups/${group.id}?tab=balances`)
  await expectBalance(page, 'You are settled up')
  await expect(page.getByText('Asha pays Chitra')).toBeVisible()

  await page.getByRole('checkbox', { name: 'Simplify debts' }).click()
  await expect(page.getByText('You pay Chitra')).toBeVisible()
  await expect(page.getByText('Asha pays you')).toBeVisible()
  await expectBalance(page, 'You owe as much as you are owed')

  await page.getByRole('checkbox', { name: 'Simplify debts' }).click()
  await page.getByRole('button', { name: 'Record: Asha to Chitra, ₹100.00' }).click()
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Simplify debts' }).click()
  await expect(page.getByText('You pay the people who paid for you.')).toBeVisible()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
})

test('after a UPI app, the payment counts only once the user says that it worked', async ({ page, request, isMobile, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Bala: 30_050 })
  expect((await asha.update({ upi_id: 'asha@okaxis' })).ok()).toBe(true)

  await openAs(page, bala, `/groups/${group.id}?tab=balances`)
  await page.getByRole('button', { name: /^Settle up: / }).click()
  await expect(page.getByText('asha@okaxis')).toBeVisible()
  // Who pays on this phone does not need the code.
  if (isMobile) await page.getByRole('button', { name: 'Show QR code' }).click()
  await expect(page.getByRole('img', { name: 'QR code to pay Asha ₹300.50' })).toBeVisible()
  // UPI apps have to refuse a payment between people that another app fills in.
  await expect(page.locator('a[href^="upi:"]')).toHaveCount(0)
  const copy = page.getByRole('button', { name: 'Copy UPI ID' })
  const copied = () => page.evaluate(() => navigator.clipboard.readText())
  const question = page.getByText('Did the payment go through?')
  if (!isMobile) {
    // A computer has no UPI apps. The user scans the code, and the form stays.
    await copy.click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await copied()).toBe('asha@okaxis')
    await expect(question).toHaveCount(0)
    return
  }
  await page.getByLabel('Amount', { exact: true }).fill('200')
  await expect(page.getByRole('img', { name: 'QR code to pay Asha ₹200.00' })).toBeVisible()

  const recorded = async () => (await (await bala.get(`/rest/v1/settlements?group_id=eq.${group.id}&select=amount,method`)).json()) as unknown[]
  await copy.click()
  await expect(question).toBeVisible()
  expect(await copied()).toBe('asha@okaxis')
  await expect(dialog(page).getByRole('heading', { name: 'Pay Asha ₹200.00' })).toBeVisible()
  await expect(dialog(page).getByText('asha@okaxis')).toBeVisible()
  await page.getByRole('button', { name: 'No', exact: true }).click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('200')
  expect(await recorded()).toEqual([])
  await page.goto(`/groups/${group.id}`)
  await expect(page.getByText('Asha paid ₹300.50')).toBeVisible()
  await expect(question).toHaveCount(0)

  // The phone closed Splitmaar in the meantime. It still asks, and still records nothing by itself.
  await page.getByRole('tab', { name: 'Balances' }).click()
  await page.getByRole('button', { name: /^Settle up: / }).click()
  await page.getByLabel('Amount', { exact: true }).fill('200')
  await copy.click()
  await expect(question).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  await expect(question).toBeVisible()
  await expect(dialog(page).getByRole('heading', { name: 'Pay Asha ₹200.00' })).toBeVisible()
  await expect(dialog(page).getByText('asha@okaxis')).toBeVisible()
  expect(await recorded()).toEqual([])

  // The first "yes" is saved, but its answer gets lost. Saying it again records nothing twice.
  let lost = false
  await page.route('**/rpc/record_settlement', async (route) => {
    if (lost) return route.continue()
    lost = true
    await route.fetch()
    await route.abort()
  })
  await page.getByRole('button', { name: 'Yes, record it' }).click()
  await expect(page.getByText('The server cannot be reached.')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, record it' }).click()
  await expectBalance(page, 'You owe ₹100.50')
  expect(await recorded()).toEqual([{ amount: 20_000, method: 'upi' }])
  await page.reload()
  await expectBalance(page, 'You owe ₹100.50')
  await expect(question).toHaveCount(0)
})

test('on an Android phone, Google Pay gets the payment as a picture of the QR code', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'A computer has no UPI apps')
  // The share menu belongs to the phone. This one is closed the first time.
  await page.addInitScript(() => {
    let isClosed = true
    navigator.canShare = () => true
    navigator.share = async (data) => {
      if (isClosed) {
        isClosed = false
        throw new DOMException('Share canceled', 'AbortError')
      }
      const bitmap = await createImageBitmap(data!.files![0]!)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
      canvas.drawImage(bitmap, 0, 0)
      const size = bitmap.width / 16
      const isDark = (x: number, y: number) => canvas.getImageData(x * 16 + 8, y * 16 + 8, 1, 1).data[0]! < 128
      Object.assign(window, { sharedCode: Array.from({ length: size }, (_, y) => Array.from({ length: size }, (__, x) => isDark(x, y))) })
    }
  })
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Bala: 200_001 })
  await asha.update({ upi_id: 'asha@okaxis' })
  await openAs(page, bala, `/groups/${group.id}?tab=balances`)
  await page.getByRole('button', { name: /^Settle up: / }).click()
  const pay = page.getByRole('button', { name: 'Pay with Google Pay' })
  const question = page.getByText('Did the payment go through?')
  // A picture of a code is not accepted for more than ₹2,000.
  await expect(page.getByText('Google Pay opens with everything filled in only up to ₹2,000.00.')).toBeVisible()
  await expect(pay).toHaveCount(0)
  await page.getByLabel('Amount', { exact: true }).fill('2000')
  await expect(pay).toBeInViewport({ ratio: 1 })

  await pay.click()
  await expect.poll(() => page.evaluate(() => 'sharedCode' in window)).toBe(false)
  await expect(question).toHaveCount(0)
  await pay.click()
  await expect(question).toBeVisible()
  const { data } = encode('upi://pay?pa=asha@okaxis&pn=Asha&am=2000.00&cu=INR&tn=Goa%20trip', { border: 4 })
  expect(await page.evaluate(() => (window as unknown as { sharedCode: boolean[][] }).sharedCode)).toEqual(data)
  await page.getByRole('button', { name: 'Yes, record it' }).click()
  await expectBalance(page, 'You owe ₹0.01')
})

test('the big "Settle up" button starts with what the user owes, and shows how to pay it', async ({ page, request, isMobile }) => {
  await page.addInitScript(() => { navigator.canShare = () => true })
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  // Ravi is the first in the list, but it is Asha who gets the most.
  const group = await apiGroup(bala, [asha], ['Ravi'])
  await spend(asha, group, 'Ravi', { Bala: 300 })
  await spend(asha, group, 'Asha', { Bala: 500 })
  await asha.update({ upi_id: 'asha@okaxis' })
  const pay = page.getByRole('button', { name: 'Pay with Google Pay' })
  const amount = page.getByLabel('Amount', { exact: true })

  await openAs(page, bala, `/groups/${group.id}`)
  await expectBalance(page, 'You owe ₹8.00')
  await page.getByRole('button', { name: 'Settle up', exact: true }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Pay Asha' })).toBeVisible()
  await expect(amount).toHaveValue('5')
  if (isMobile) await expect(pay).toBeInViewport({ ratio: 1 })
  else await expect(page.getByRole('img', { name: 'QR code to pay Asha ₹5.00' })).toBeVisible()

  // The amount follows the person, until the user changes it.
  await choose(page, 'Who received it', 'Ravi')
  await expect(amount).toHaveValue('3')
  await expect(page.getByText('Ravi has no UPI ID in Splitmaar')).toBeVisible()
  await expect(pay).toHaveCount(0)
  await amount.fill('2')
  await choose(page, 'Who received it', 'Asha')
  await expect(amount).toHaveValue('2')
  if (!isMobile) return
  await expect(pay).toBeEnabled()

  // Without an amount the button stays, and says what is missing.
  await amount.fill('')
  await expect(pay).toBeDisabled()
  await expect(page.getByText('Enter the amount first.')).toBeVisible()
})

test('without a UPI ID, or in another currency, payments are still recorded', async ({ page, request }) => {
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Bala: 10_000 })
  await openAs(page, bala, `/groups/${group.id}?tab=balances`)
  await page.getByRole('button', { name: /^Settle up: / }).click()
  await pick(page, 'How', 'UPI')
  await expect(page.getByText('Asha has no UPI ID in Splitmaar')).toBeVisible()
  await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expectBalance(page, 'You are settled up')

  const dollars = await apiGroup(asha, [bala], [], 'USD')
  await spend(asha, dollars, 'Asha', { Bala: 123_456 })
  await page.goto('/groups')
  await expect(page.getByText('You owe', { exact: true }).first()).toBeVisible()
  await page.goto(`/groups/${dollars.id}?tab=balances`)
  await expectBalance(page, 'You owe $1,234.56')
  await page.getByRole('button', { name: /^Settle up: / }).click()
  await expect(page.getByRole('radio', { name: 'Cash' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'UPI' })).toHaveCount(0)
})

test('the summary uses real names, and an archived group is read-only', async ({ page, request, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Some systems offer a share sheet, which a test cannot read.
  await page.addInitScript(() => delete (Navigator.prototype as { share?: unknown }).share)
  const [asha, bala] = [await apiUser(request, 'Asha'), await apiUser(request, 'Bala')]
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Bala: 10_000 })
  await openAs(page, asha, `/groups/${group.id}?tab=balances`)
  await expect(page.getByText('Bala pays you')).toBeVisible()
  await page.getByRole('button', { name: 'Copy summary' }).click()
  await expect(page.getByText('Summary copied.')).toBeVisible()
  // Windows ends clipboard lines in its own way.
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')
  expect(copied).toBe('*Goa trip* on Splitmaar\nTo settle up:\n• Bala pays Asha ₹100.00')

  expect((await asha.rpc('update_group', { p_group_id: group.id, p_archived: true })).ok()).toBe(true)
  await page.reload()
  await expect(page.getByText('This group is archived.')).toBeVisible()
  await expectBalance(page, 'You are owed ₹100.00')
  await expect(page.getByRole('checkbox', { name: 'Simplify debts' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /Settle up|Record/ })).toHaveCount(0)
})

test('a long list of payments loads in pages, newest first', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Ravi'])
  // 35 payments on two dates, so the page break falls inside one day.
  for (let number = 1; number <= 35; number++) {
    const response = await asha.rpc('record_settlement', {
      p_id: randomUUID(), p_group_id: group.id, p_from_member_id: group.members.Ravi, p_to_member_id: group.members.Asha, p_amount: number * 100,
      p_method: 'cash', p_settled_on: number <= 5 ? '2026-12-02' : '2026-12-01',
    })
    expect(response.ok()).toBe(true)
  }
  const expected = [...Array.from({ length: 5 }, (_, i) => 5 - i), ...Array.from({ length: 30 }, (_, i) => 35 - i)].map((number) => `Ravi paid you ₹${number}.00`)

  await openAs(page, asha, `/groups/${group.id}?tab=balances`)
  const rows = page.getByText(/^Ravi paid you/)
  await expect(rows).toHaveText(expected.slice(0, 30))
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(rows).toHaveText(expected)
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0)
  // The balance counts all of them, not only the ones on screen.
  await expectBalance(page, 'You owe ₹630.00')
})
