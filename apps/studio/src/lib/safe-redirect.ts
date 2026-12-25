/** Where to go after signing in. The address comes from a link, so only a path of this site counts. */
export function safeRedirect(value: unknown): string {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : '/'
}
