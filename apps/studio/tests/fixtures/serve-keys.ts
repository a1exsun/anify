const send = globalThis.fetch

/** Answers the download of Google's keys with the keys of the test and refuses every other outbound request, except those to a stand-in of the test. */
export function serveKeys(keySet: unknown, standIn?: string): void {
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (standIn && url.startsWith(`${standIn}/`)) return send(input, init)
    if (!url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/')) throw new Error('Outbound requests are disabled in tests')
    return Response.json(keySet)
  }
}
