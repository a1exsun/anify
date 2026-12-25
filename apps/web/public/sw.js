// Retires the service worker of the preview that lived at this address before. No page here registers this file: only a
// browser that still has that worker fetches it, as an update. Without it the old worker answers every page from its cache.
self.addEventListener('install', (event) => {
  self.skipWaiting()
  // The only cache it is known to have made. Any other cache, and every other kind of storage, is left alone.
  event.waitUntil(caches.delete(`workbox-precache-v2-${self.registration.scope}`))
})

// Most old addresses do not exist here, so they lead to the start page.
const home = (url) => new URL(url).pathname === '/adventure/' ? '/adventure/' : '/'

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // The old pages reload themselves now as well. Browsers hold those reloads back until this is done, but only the ones that
  // start before the worker is gone. shortcut: half a second for that, a tab that needs longer can end on the 404 page.
  await new Promise((resolve) => setTimeout(resolve, 500))
  const pages = await self.clients.matchAll({ type: 'window' })
  await self.registration.unregister()
  // Without a worker nothing can repeat this. A reload that is still held back is replaced, so each tab loads once.
  await Promise.allSettled(pages.map((page) => page.navigate(home(page.url))))
})()))

// Only for a reload that was held back and not replaced: it would end on the 404 page. That page handles these two by itself.
self.addEventListener('fetch', (event) => {
  const { pathname } = new URL(event.request.url)
  if (event.request.mode !== 'navigate' || ['/login', '/register', home(event.request.url)].includes(pathname)) return
  event.respondWith(Response.redirect('/'))
})
