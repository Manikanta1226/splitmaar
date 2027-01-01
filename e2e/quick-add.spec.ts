import { expect, test, type Page } from '@playwright/test'
import { addDays, localDate } from '../src/domain/dates'
import { apiGroup, apiUser, homeHeading, openAs, pick, saveButton } from './helpers'

const line = (page: Page) => page.getByRole('textbox', { name: 'Type it in one line' })
const sheet = (page: Page) => page.getByRole('dialog')
const checkbox = (page: Page, name: string) => page.getByRole('checkbox', { name })

/** A photo of a printed bill. */
async function billPhoto(page: Page): Promise<Buffer> {
  await page.setContent(`
    <pre id="bill" style="display:inline-block;margin:0;padding:40px;background:#fff;color:#111;font:600 26px/1.5 monospace">      UDUPI GARDEN
  12 MG Road, Bengaluru

Date: 14/12/2026
------------------------------
Masala Dosa    2       240.00
Filter Coffee  2       100.00
Idli Vada      1       110.00
------------------------------
Sub Total              450.00
CGST 2.5%               11.25
SGST 2.5%               11.25
------------------------------
GRAND TOTAL            472.50

     Thank you, visit again</pre>`)
  return page.locator('#bill').screenshot()
}

test('one typed line fills the form of the right group', async ({ page, request }) => {
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala', 'Ravi'])
  await openAs(page, asha, '/')
  await page.getByRole('button', { name: 'Add expense' }).click()
  await line(page).fill('Dinner 1200 with Bala yesterday')
  await expect(sheet(page).getByText('₹1,200.00')).toBeVisible()
  await expect(sheet(page).getByText('Dinner · Yesterday')).toBeVisible()
  await expect(sheet(page).getByRole('link', { name: /Goa trip/ })).toContainText('Between you, Bala')
  // With a name in it, it is not a personal expense.
  await expect(sheet(page).getByRole('link', { name: /Personal/ })).toHaveCount(0)
  // The cross empties the field, and everything can be chosen again.
  await sheet(page).getByRole('button', { name: 'Clear Type it in one line' }).click()
  await expect(sheet(page).getByText('₹1,200.00')).toHaveCount(0)
  await expect(sheet(page).getByRole('link', { name: /Personal/ })).toBeVisible()
  await line(page).fill('Dinner 1200 with Bala yesterday')
  await line(page).press('Enter')

  await page.waitForURL(`**/groups/${group.id}/expenses/new`)
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1200')
  await expect(page.getByLabel('What was it for?')).toHaveValue('Dinner')
  await expect(page.getByLabel('Date')).toHaveValue(addDays(localDate(), -1))
  await expect(page.getByRole('button', { name: 'Category Food & dining' })).toBeVisible()
  await expect(checkbox(page, 'Bala')).toBeChecked()
  await expect(checkbox(page, 'Ravi')).not.toBeChecked()
  await saveButton(page).click()
  // Back to where it started, on Home.
  await expect(homeHeading(page)).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  await expect(page.getByRole('link', { name: 'Dinner' })).toContainText('You lent₹600.00')

  // What was typed is used once. The next form starts empty.
  await page.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('')
})

test('a message from the bank becomes a personal expense, and a code is refused', async ({ page, request, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only this browser lets a test fill the clipboard')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const asha = await apiUser(request, 'Asha')
  await apiGroup(asha, [], ['Bala'])
  await openAs(page, asha, '/')
  await page.getByRole('button', { name: 'Add expense' }).click()

  const copy = (text: string) => page.evaluate((value) => navigator.clipboard.writeText(value), text)
  await copy('123456 is your OTP for a payment of Rs 450 at Swiggy. Do not share it.')
  await page.getByRole('button', { name: 'Paste a message' }).click()
  await expect(sheet(page).getByText('This message has a code that only you should know.')).toBeVisible()
  await copy('Rs.900.00 credited to your A/C *1234 by UPI from BALA on 30-12-26.')
  await page.getByRole('button', { name: 'Paste a message' }).click()
  await expect(sheet(page).getByText('money that you received')).toBeVisible()

  await copy('Sent Rs.450.00 from HDFC Bank A/C *1234 to SWIGGY on 14/12/26. UPI Ref 636512345678. Not you? Call 18002586161')
  await page.getByRole('button', { name: 'Paste a message' }).click()
  await expect(sheet(page).getByText('₹450.00')).toBeVisible()
  await sheet(page).getByRole('link', { name: /Personal/ }).click()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('450')
  await expect(page.getByLabel('Date')).toHaveValue('2026-12-14')
  await expect(page.getByRole('radio', { name: 'UPI' })).toBeChecked()
  await saveButton(page).click()
  await expect(homeHeading(page)).toBeVisible()
  await page.goto('/personal')
  await expect(page.getByRole('listitem').filter({ hasText: '₹450.00' })).toContainText('Swiggy')
})

test('the photo of a bill gives the amount, the date and the items', async ({ page, request }) => {
  // Reading a picture takes some seconds, and more on a busy computer.
  test.slow()
  const asha = await apiUser(request, 'Asha')
  const group = await apiGroup(asha, [], ['Bala'])
  const buffer = await billPhoto(page)
  const elsewhere: string[] = []
  page.on('request', (sent) => { if (!/^(blob|data):|localhost|127\.0\.0\.1/.test(sent.url())) elsewhere.push(sent.url()) })

  await openAs(page, asha, '/')
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByLabel('Choose a photo of a bill').setInputFiles({ name: 'bill.png', mimeType: 'image/png', buffer })
  await expect(sheet(page).getByRole('progressbar')).toBeVisible()
  await expect(sheet(page).getByText('₹472.50')).toBeVisible({ timeout: 60_000 })
  await expect(sheet(page).getByText('Udupi Garden · Mon, 14 Dec · 3 items').or(sheet(page).getByText('Udupi Garden · 14 Dec 2026 · 3 items'))).toBeVisible()
  await sheet(page).getByRole('link', { name: /Goa trip/ }).click()

  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('472.50')
  await expect(page.getByRole('img', { name: 'Receipt' })).toBeVisible()
  await pick(page, 'How to split', 'Items')
  await expect(page.getByRole('textbox', { name: 'Item 1' })).toHaveValue('Masala Dosa')
  await page.getByRole('group', { name: 'Who had item 1' }).getByRole('checkbox', { name: 'You' }).check()
  for (const item of [2, 3]) await page.getByRole('group', { name: `Who had item ${item}` }).getByRole('checkbox', { name: 'Bala' }).check()
  await expect(page.getByText('Tax, tip and other charges: ₹22.50')).toBeVisible()
  await saveButton(page).click()
  await expect(homeHeading(page)).toBeVisible()
  await page.goto(`/groups/${group.id}`)
  // 240 of 450 and the same part of the tax: Bala had 210 and pays 220.50.
  await expect(page.getByRole('link', { name: 'Udupi Garden' })).toContainText('You lent₹220.50')
  await page.getByRole('link', { name: 'Udupi Garden' }).click()
  await expect(page.getByRole('img', { name: 'Receipt, open in full size' })).toBeVisible()
  // The photo was read on this device.
  expect(elsewhere).toEqual([])
})

test.describe('with the installed app', () => {
  test.use({ serviceWorkers: 'allow' })

  test('the share menu of a phone hands over a text and a photo', async ({ page, context, request }) => {
    test.slow()
    const worker = await request.get('/service-worker.js')
    test.skip(!worker.headers()['content-type']?.includes('javascript'), 'needs the production build')
    const asha = await apiUser(request, 'Asha')
    await apiGroup(asha, [], ['Bala'])
    const photo = (await billPhoto(page)).toString('base64')
    await openAs(page, asha, '/')
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await page.reload()

    /** What Android does with the "share_target" of the manifest. */
    const shareInto = (fields: { text?: string; photo?: string }) =>
      page.evaluate((values) => {
        const form = Object.assign(document.createElement('form'), { method: 'POST', action: '/add', enctype: 'multipart/form-data' })
        const text = Object.assign(document.createElement('input'), { name: 'text', value: values.text ?? '' })
        const file = Object.assign(document.createElement('input'), { type: 'file', name: 'photo' })
        if (values.photo) {
          const files = new DataTransfer()
          files.items.add(new File([Uint8Array.from(atob(values.photo), (letter) => letter.charCodeAt(0))], 'bill.png', { type: 'image/png' }))
          file.files = files.files
        }
        form.append(text, file)
        document.body.append(form)
        form.submit()
      }, fields)

    const asked: string[] = []
    context.on('request', (one) => { if (one.serviceWorker()) asked.push(one.url()) })
    await shareInto({ text: 'Paid Rs 120 to Metro Station via UPI' })
    await expect(page).toHaveURL(/\/add\?text=/)
    await expect(page.getByText('₹120.00')).toBeVisible()
    // The message is a part of the address, and stays on this device.
    expect(asked.filter((address) => address.includes('Metro'))).toEqual([])
    expect(asked).toContain(new URL('/', page.url()).href)

    await shareInto({ photo })
    await expect(page).toHaveURL(/\/add\?photo=1/)
    await expect(page.getByText('₹472.50')).toBeVisible({ timeout: 60_000 })
  })
})
