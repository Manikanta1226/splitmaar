// Part of the service worker. Whoever opens Splitmaar gets the newest version from the server.
// Without a connection, or when the server is down or slow, the copy on the device opens.
const PATIENCE = 3000
self.addEventListener('fetch', (event) => {
  const { method, mode } = event.request
  if (method !== 'GET' || mode !== 'navigate') return
  event.respondWith((async () => {
    // Every address has the same page. The server does not learn which one it is, because it can hold a
    // message from the bank, see share-target.js.
    const page = fetch('/', { cache: 'no-cache' })
    const inTime = await Promise.race([page, new Promise((resolve) => setTimeout(resolve, PATIENCE))]).catch(() => undefined)
    if (inTime?.ok) return inTime
    // While a newer copy is being stored there are two. The first one is the older, and the only complete one.
    return (await caches.match('/index.html', { ignoreSearch: true })) ?? page
  })())
})
