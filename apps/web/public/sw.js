// Retires the service worker of the preview that lived at this address before. No page here registers this file: only a
// browser that still has that worker fetches it, as an update. Without it the old worker answers every page from its cache.
self.addEventListener('install', (event) => {
  self.skipWaiting()
  // The only cache it is known to have made. Any other cache, and every other kind of storage, is left alone.
  event.waitUntil(caches.delete(`workbox-precache-v2-${self.registration.scope}`))
})

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // Quick on purpose: the old pages reload themselves now as well, and WebKit would load them twice if this came later.
  const pages = await self.clients.matchAll({ type: 'window' })
  await self.registration.unregister()
  // Without a worker nothing can repeat this. Most old addresses do not exist here, so they lead to the start page.
  await Promise.allSettled(pages.map((page) => page.navigate(new URL(page.url).pathname === '/adventure/' ? '/adventure/' : '/')))
})()))
