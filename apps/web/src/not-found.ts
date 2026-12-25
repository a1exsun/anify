// The former preview sends signed-out visitors from / to /login, and its worker leaves only /login and /register to the
// network. A redirect to / would be answered by that worker with the old page again, without end. So it has to go first.
const worker = `${location.origin}/sw.js`

async function retire({ serviceWorker }: Navigator) {
  const registration = await serviceWorker.getRegistration('/')
  const known = registration?.scope === `${location.origin}/`
    && [registration.active, registration.waiting, registration.installing].some((found) => found?.scriptURL === worker)
  // The new sw.js may have removed the registration a moment ago, while this page is still under its control.
  if (!known && serviceWorker.controller?.scriptURL !== worker) return
  await caches.delete(`workbox-precache-v2-${location.origin}/`)
  if (known) await registration.unregister()
  // As long as a worker is left, / could lead back here. Then the link on the page has to do.
  if (await serviceWorker.getRegistration('/')) return
  location.replace('/')
}

if (['/login', '/register'].includes(location.pathname) && 'serviceWorker' in navigator) void retire(navigator)
