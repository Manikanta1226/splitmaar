import { devices, expect, test, type Page } from '@playwright/test'
import { createAccount, emailFor, enterCode, expectSignedInAs, finishAccount, newUsername, openProfile, PASSWORD, readCode, requestCode, signIn } from './helpers'

const WRONG = 'Wrong username, email or password.'

test('create an account, then sign in with the username or the email', async ({ page }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  await expectSignedInAs(page, username)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Asha')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await signIn(page, username, 'wrong-password')
  await expect(page.getByText(WRONG)).toBeVisible()
  await signIn(page, username.toUpperCase(), PASSWORD)
  await expectSignedInAs(page, username)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await signIn(page, emailFor(username), PASSWORD)
  await expectSignedInAs(page, username)
})

test('a page file that no longer exists is loaded again from the server', async ({ page }) => {
  // What an open app meets after a new version is deployed: the old file is gone until the page is reloaded.
  let outdated = true
  await page.route(/HomePage/, (route) => (outdated ? route.abort() : route.continue()))
  page.on('request', (request) => {
    if (request.isNavigationRequest() && new URL(request.url()).pathname === '/') outdated = false
  })
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  expect(outdated).toBe(false)
  await expectSignedInAs(page, username)
})

test('mistakes while creating an account are explained', async ({ page, browser }) => {
  const taken = newUsername()
  await createAccount(page, taken, 'Asha')

  const other = await (await browser.newContext()).newPage()
  const username = newUsername()
  await other.goto('/login/email')
  await other.getByRole('button', { name: 'Send code' }).click()
  await expect(other.getByText('Enter your email address')).toBeVisible()
  await requestCode(other, emailFor(username))
  await enterCode(other, '00000000')
  await expect(other.getByText('That code is wrong or has expired.')).toBeVisible()

  // The page may reload while the user is reading the email.
  await other.reload()
  await enterCode(other, await readCode(other.request, emailFor(username)))
  await other.getByLabel('Username', { exact: true }).fill('a b')
  await other.getByLabel('Password', { exact: true }).fill('short')
  await other.getByRole('button', { name: 'Save and continue' }).click()
  await expect(other.getByText('Enter your name')).toBeVisible()
  await expect(other.getByText('Use 3 to 20 letters, numbers or underscores')).toBeVisible()
  await expect(other.getByText('Use at least 8 characters')).toBeVisible()

  await finishAccount(other, taken, 'Bala')
  await expect(other.getByText('That username is taken. Try another one.')).toBeVisible()
  await finishAccount(other, username, 'Bala')
  await expectSignedInAs(other, username)
  await other.context().close()
})

test('reset a forgotten password', async ({ page, browser }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')

  // A different device, where nobody is signed in.
  const other = await (await browser.newContext()).newPage()
  await other.goto('/login')
  await other.getByRole('link', { name: 'Forgot password?' }).click()
  await requestCode(other, emailFor(username))
  await enterCode(other, await readCode(other.request, emailFor(username), 2))
  await expect(other.getByRole('heading', { name: 'Choose a new password' })).toBeVisible()
  await expect(other.getByLabel('Username', { exact: true })).toHaveCount(0)
  await other.getByLabel('New password').fill('another-horse-7')
  await other.getByRole('button', { name: 'Save and continue' }).click()
  await expectSignedInAs(other, username)

  await other.getByRole('button', { name: 'Sign out' }).click()
  await signIn(other, username, PASSWORD)
  await expect(other.getByText(WRONG)).toBeVisible()
  await signIn(other, username, 'another-horse-7')
  await expectSignedInAs(other, username)
  await other.context().close()
})

test('edit the profile and picture', async ({ page }) => {
  await createAccount(page, newUsername(), 'Asha')
  await openProfile(page)

  await page.getByLabel('UPI ID (optional)').fill('asha@gmail.com')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/does not look like a UPI ID/)).toBeVisible()

  await page.getByLabel('Name', { exact: true }).fill('Asha Rao')
  await page.getByLabel('UPI ID (optional)').fill('asha@okaxis')
  await page.locator('.v-select').click()
  await page.getByRole('option', { name: 'USD' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Profile saved')).toBeVisible()

  // A noisy 1600 x 1200 photo, several MB as PNG, must be compressed before upload.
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
  const buffer = Buffer.from(photo, 'base64')
  expect(buffer.length).toBeGreaterThan(2_000_000)
  const upload = page.waitForRequest((request) => request.url().includes('/storage/v1/object/avatars/') && request.method() === 'POST')
  await page.getByLabel('Choose a picture').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer })
  expect(Number((await (await upload).allHeaders())['content-length'])).toBeLessThan(55_000)
  await expect(page.getByText('Picture updated')).toBeVisible()

  await page.reload()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Asha Rao')
  await expect(page.getByLabel('UPI ID (optional)')).toHaveValue('asha@okaxis')
  await expect(page.locator('form').getByText('USD')).toBeVisible()
  await expect(page.locator('main section img')).toHaveAttribute('src', /\/avatars\//)
})

test('change the password', async ({ page }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  await openProfile(page)
  await page.getByRole('button', { name: 'Change password' }).click()
  await page.getByLabel('New password').fill('another-horse-7')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Password changed')).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await signIn(page, username, PASSWORD)
  await expect(page.getByText(WRONG)).toBeVisible()
  await signIn(page, username, 'another-horse-7')
  await expectSignedInAs(page, username)
})

test('delete the account', async ({ page }) => {
  const username = newUsername()
  await createAccount(page, username, 'Asha')
  await openProfile(page)
  await page.getByRole('button', { name: 'Delete account' }).click()
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Delete account' })
  await expect(confirm).toBeDisabled()
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  await confirm.click()
  await expect(page).toHaveURL(/\/login$/)

  await signIn(page, username, PASSWORD)
  await expect(page.getByText(WRONG)).toBeVisible()
})

test('after a cancelled Google sign-in, going back does not show it again', async ({ page }) => {
  await page.goto('/login')
  await page.goto('/auth/callback?error=access_denied&error_code=access_denied')
  await expect(page.getByText('Google sign-in was cancelled.')).toBeVisible()
  await page.getByRole('link', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.getByRole('link', { name: 'Create account' }).click()
  await expect(page.getByRole('button', { name: 'Send code' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('the website offers the Android app, but not on an iPhone', async ({ page, browser }) => {
  const download = (on: Page) => on.getByRole('link', { name: 'Download Android app' })
  const file = 'https://github.com/example/splitmaar/releases/latest/download/splitmaar.apk'
  await createAccount(page, newUsername(), 'Asha')
  await openProfile(page)
  await expect(download(page)).toHaveAttribute('href', file)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(download(page)).toHaveAttribute('href', file)

  const iPhone = await (await browser.newContext(devices['iPhone 15'])).newPage()
  await iPhone.goto('/login')
  await expect(iPhone.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(download(iPhone)).toHaveCount(0)
})
