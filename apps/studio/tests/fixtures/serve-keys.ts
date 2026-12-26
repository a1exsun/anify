/** Answers the download of Google's keys with the keys of the test and refuses every other outbound request. */
export function serveKeys(keySet: unknown): void {
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/')) throw new Error('Outbound requests are disabled in tests')
    return Response.json(keySet)
  }
}
