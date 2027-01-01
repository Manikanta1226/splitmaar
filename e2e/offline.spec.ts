import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test'
import { apiGroup, apiUser, type ApiUser, homeHeading, openAs, openProfile, saveButton, signIn, PASSWORD, spend, url } from './helpers'

/** What this device keeps of the loaded data. */
const savedData = (page: Page): Promise<string> =>
  page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('splitmaar')
    opening.onerror = () => reject(new Error('IndexedDB did not open'))
    opening.onsuccess = () => {
      const reading = opening.result.transaction('cache').objectStore('cache').get('queries')
      reading.onsuccess = () => {
        opening.result.close()
        resolve(JSON.stringify(reading.result ?? null, (_, value: unknown) => (typeof value === 'bigint' ? String(value) : value)))
      }
    }
  }))

const offlineBanner = (page: Page) => page.getByText('You are offline. You see what was saved on this device, and cannot change anything.')

async function friendsWithDinner(request: APIRequestContext) {
  const [asha, bala] = await Promise.all([apiUser(request, 'Asha'), apiUser(request, 'Bala')])
  const group = await apiGroup(asha, [bala])
  await spend(asha, group, 'Asha', { Asha: 25_000, Bala: 25_000 }, 'Dinner')
  return { asha, bala, group }
}

test.describe('with the installed app', () => {
  test.use({ serviceWorkers: 'allow' })
  // The development server has no service worker, on purpose: it would keep showing old code.
  test.beforeEach(async ({ request }) => {
    const worker = await request.get('/service-worker.js')
    test.skip(!worker.headers()['content-type']?.includes('javascript'), 'needs the production build')
  })
  const workerReady = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready))

  test('without a connection the app opens, shows what was saved and refuses changes', async ({ page, context, request }) => {
    const { asha, bala, group } = await friendsWithDinner(request)
    await openAs(page, asha, '/')
    await workerReady(page)
    await page.goto(`/groups/${group.id}`)
    await expect(page.getByRole('link', { name: /Dinner/ })).toBeVisible()
    await page.getByRole('tab', { name: 'Balances' }).click()
    await expect(page.getByText('Bala pays you')).toBeVisible()
    await expect.poll(() => savedData(page)).toContain('Dinner')
    await expect.poll(() => savedData(page)).toContain('balances')

    await context.setOffline(true)
    await expect(offlineBanner(page)).toBeVisible()
    // Hours later, when the sign-in has expired too, the app is started again.
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((name) => name.endsWith('-auth-token'))!
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: 1_700_000_000 }))
    })
    await page.goto('/')
    await expect(homeHeading(page)).toBeVisible()
    await expect(offlineBanner(page)).toBeVisible()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Groups' }).click()
    await expect(page.getByRole('heading', { name: 'Groups', exact: true })).toBeVisible()
    await page.getByRole('link', { name: /Goa trip/ }).click()
    await expect(page.getByRole('link', { name: /Dinner/ })).toContainText('₹500.00')
    await expect(page.getByTestId('my-balance')).toContainText('₹250.00')
    await page.getByRole('tab', { name: 'Balances' }).click()
    await expect(page.getByText('Bala pays you')).toBeVisible()

    // Changes are refused with a reason, and nothing is kept for later.
    await page.getByRole('button', { name: 'Add expense' }).click()
    await expect(page.getByText('You are offline. Adding an expense needs a connection.')).toBeVisible()
    await page.getByRole('link', { name: 'Members and settings' }).click()
    await page.getByRole('button', { name: 'Leave group' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
    await expect(page.getByText('You are offline. This needs a connection.')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    // This screen was never opened with a connection.
    await page.goto('/personal')
    await expect(page.getByText('Not saved on this device').first()).toBeVisible()

    // Back online, everything goes on by itself with what happened in the meantime.
    await spend(bala, group, 'Bala', { Asha: 5_000, Bala: 5_000 }, 'Breakfast')
    await page.goto(`/groups/${group.id}`)
    await expect(page.getByRole('link', { name: /Dinner/ })).toBeVisible()
    await context.setOffline(false)
    await expect(offlineBanner(page)).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Breakfast/ })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('my-balance')).toContainText('₹200.00')
  })

  test('the newest version opens, or the copy on the device when the server is slow or down', async ({ page, context }) => {
    const opensWith = async (title: string, answer: (route: Route) => unknown) => {
      // The service worker asks for the same page, whatever the address.
      await context.route('/', answer)
      await page.goto('/login')
      await expect(page).toHaveTitle(title)
      await expect(page.getByLabel('Username or email')).toBeVisible()
      await context.unroute('/')
    }
    await page.goto('/login')
    await workerReady(page)
    await opensWith('The next version', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<title>Splitmaar', '<title>The next version') })
    })
    await opensWith('Splitmaar', (route) => route.fulfill({ status: 503 }))
    await opensWith('Splitmaar', () => 'no answer')
  })

  test('a browser that kept an old version gets the newest one by itself', async ({ page, context }) => {
    // Until 1 January 2027 the service worker was called sw.js and always opened its own copy.
    await context.route('/sw.js', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: `self.addEventListener('fetch', (event) => {
        if (event.request.mode === 'navigate') event.respondWith(new Response('<h1>Old version</h1>', { headers: { 'content-type': 'text/html' } }))
      })`,
    }))
    await page.goto('/icon.svg')
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready })
    await context.unroute('/sw.js')
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Old version' })).toBeVisible()
    await expect(page.getByLabel('Username or email')).toBeVisible()
    // And it keeps a new copy for the time without a connection.
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL)).toMatch(/service-worker\.js$/)
  })

  test('the app can be installed', async ({ page, context }) => {
    await page.goto('/login')
    await workerReady(page)
    const browser = await context.newCDPSession(page)
    const { installabilityErrors } = await browser.send('Page.getInstallabilityErrors')
    // Every test runs in a private window, where the browser never offers it.
    expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')).toEqual([])
    const { data, errors } = await browser.send('Page.getAppManifest')
    expect(errors).toEqual([])
    const { name, icons } = JSON.parse(data!) as { name: string; icons: { src: string; sizes: string; purpose?: string }[] }
    expect(name).toBe('Splitmaar')
    expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose ?? 'any'}`)).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']))
    for (const { src, sizes } of icons) {
      const width = await page.evaluate(async (address) => { const image = new Image(); image.src = address; await image.decode(); return image.naturalWidth }, new URL(src, page.url()).href)
      expect(width, src).toBe(Number.parseInt(sizes))
    }
  })
})

test('a form that was open keeps its text, and can be saved once the connection is back', async ({ page, context, request }) => {
  const { asha, group } = await friendsWithDinner(request)
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await page.getByLabel('Amount', { exact: true }).fill('300')
  await page.getByLabel('What was it for?').fill('Taxi')
  await context.setOffline(true)
  await expect(offlineBanner(page)).toBeVisible()
  await expect(saveButton(page)).toBeDisabled()
  await context.setOffline(false)
  await expect(page.getByLabel('What was it for?')).toHaveValue('Taxi')
  await saveButton(page).click()
  await expect(page.getByRole('link', { name: /Taxi/ })).toContainText('₹300.00')
})

test('a page that stayed open loads a new version when the user comes back, but never closes a form', async ({ page, request }) => {
  const { asha, group } = await friendsWithDinner(request)
  await openAs(page, asha, `/groups/${group.id}/expenses/new`)
  await page.getByLabel('What was it for?').fill('Taxi')
  let loads = 0
  page.on('load', () => loads++)
  const question = /\/\?newest$/
  await page.route(question, (route) => route.fulfill({ contentType: 'text/html', body: '<script type="module" src="/assets/the-next-version.js"></script>' }))
  const comeBack = async () => {
    const answer = page.waitForResponse(question)
    await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))
    await answer
  }

  await comeBack()
  await expect(page.getByText('A new version is ready.')).toBeVisible()
  await expect(page.getByLabel('What was it for?')).toHaveValue('Taxi')
  await page.getByRole('button', { name: 'Later' }).click()
  // The question after a payment is in this dialog too.
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Settle up', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await comeBack()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await comeBack()
  await expect.poll(() => loads).toBe(1)
  // At the same place as before.
  await expect(page.getByText('Bala pays you')).toBeVisible()
})

test('a server that does not answer is told apart from being offline', async ({ page, request }) => {
  const { asha } = await friendsWithDinner(request)
  await openAs(page, asha, '/groups')
  await expect(page.getByRole('link', { name: /Goa trip/ })).toBeVisible()
  await expect.poll(() => savedData(page)).toContain('Goa trip')
  await page.route(`${url}/rest/**`, (route) => route.abort())
  await page.reload()
  await expect(page.getByText('The server does not answer. You may see older data. Try again in a few minutes.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Goa trip/ })).toBeVisible()
  // The failed attempt is written down too, half a second later. It must not replace the older data.
  await page.waitForTimeout(1000)
  await page.reload()
  await expect(page.getByText('The server does not answer.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Goa trip/ })).toBeVisible()
  // A screen without saved data says so as well, and can be tried again. A paused project answers like this.
  await page.unroute(`${url}/rest/**`)
  await page.route(`${url}/rest/**`, (route) => route.fulfill({ status: 540, contentType: 'text/html', body: '<h1>Project paused</h1>', headers: { 'access-control-allow-origin': '*' } }))
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Personal' }).click()
  await expect(page.getByText('Your expenses did not load')).toBeVisible()
  await expect(page.getByText('The server cannot be reached. Check your connection and try again in a few minutes.').first()).toBeVisible()
  await page.unroute(`${url}/rest/**`)
  await page.getByRole('button', { name: 'Try again' }).first().click()
  await expect(page.getByText('No personal expenses yet')).toBeVisible()
  await expect(page.getByText('The server does not answer.')).toHaveCount(0)
})

test('signing out leaves nothing on the device for the next person', async ({ page, context, request }) => {
  const { asha } = await friendsWithDinner(request)
  const chitra: ApiUser = await apiUser(request, 'Chitra')
  await openAs(page, asha, '/groups')
  await expect(page.getByRole('link', { name: /Goa trip/ })).toBeVisible()
  await expect.poll(() => savedData(page)).toContain('Goa trip')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
  await openProfile(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  expect(await savedData(page)).toBe('null')

  await signIn(page, chitra.username, PASSWORD)
  await expect(homeHeading(page)).toHaveText(/Chitra/)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Groups' }).click()
  await expect(page.getByText('No groups yet')).toBeVisible()
  await expect.poll(() => savedData(page)).toContain('Chitra')
  expect(await savedData(page)).not.toContain('Goa trip')
  await context.setOffline(true)
  await expect(page.getByText('Goa trip')).toHaveCount(0)
})
