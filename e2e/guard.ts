import { test as base, expect } from '@playwright/test'

/** Records and blocks every request that leaves the test server. Any left at the end fails the test. */
export const test = base.extend<{ outbound: string[] }>({
  outbound: [async ({ context, baseURL }, use) => {
    const outbound: string[] = []
    const origin = new URL(baseURL!).origin
    await context.route((url) => url.origin !== origin, async (route) => {
      outbound.push(route.request().url())
      await route.abort()
    })
    await context.routeWebSocket((url) => url.host !== new URL(origin).host, async (socket) => {
      outbound.push(socket.url())
      await socket.close()
    })
    await use(outbound)
    expect(outbound, 'requests outside the test server').toEqual([])
  }, { auto: true }],
})

export { expect }
