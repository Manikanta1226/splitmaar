// Part of the service worker. Android's share menu sends a text, or the photo of a bill, as a
// form. The photo waits here until the page that opens next takes it.
self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  if (method !== 'POST' || new URL(url).pathname !== '/add') return
  event.respondWith((async () => {
    const form = await event.request.formData()
    const text = ['title', 'text', 'url'].map((name) => form.get(name)).filter((value) => typeof value === 'string' && value).join('\n')
    const address = new URLSearchParams(text ? { text } : {})
    const photo = form.get('photo')
    if (photo instanceof File && photo.size > 0) {
      await (await caches.open('shared')).put('/shared-photo', new Response(photo, { headers: { 'content-type': photo.type } }))
      address.set('photo', '1')
    }
    return Response.redirect(`/add?${address}`, 303)
  })())
})
