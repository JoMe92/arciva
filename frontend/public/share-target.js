// Part of the service worker: takes photos that other apps share with Arciva.
// They wait in a cache until the page /share has imported them. Each says whose it is, as the
// page has noted it, see `src/features/hub/sharedPhotos.ts`.
const store = async (request) => {
  const note = await (await caches.open('arciva-shared-owner')).match('/shared-photos-owner')
  const owner = note && (await note.text())
  const photos = (await request.formData()).getAll('photos')
  const cache = await caches.open('arciva-shared')
  const now = Date.now()
  await Promise.all(
    photos.map((photo, index) =>
      cache.put(
        `/shared-photos/${now}-${String(index).padStart(4, '0')}`,
        new Response(photo, {
          headers: {
            'Content-Type': photo.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(photo.name || 'photo.jpg'),
            ...(owner ? { 'X-Owner': owner } : {}),
          },
        })
      )
    )
  )
  return Response.redirect('/share', 303)
}

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  if (method === 'POST' && new URL(url).pathname === '/share')
    event.respondWith(store(event.request))
})
