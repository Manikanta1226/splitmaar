// For browsers that were last here before 2 January 2027. Their service worker always opens its own old copy,
// and was only replaced after a visit long enough to store every file of the new version. It looks for a newer
// one under this name. This one replaces it at once, and loads the open pages again, now from the server.
// From then on they use service-worker.js.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((pages) => {
    for (const page of pages) page.navigate(page.url).catch(() => undefined)
  }))
})
