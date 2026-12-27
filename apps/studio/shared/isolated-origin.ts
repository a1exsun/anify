/**
 * Cookies span ports and subdomains, so the game host must be another site.
 * shortcut: compares the last two labels instead of the public suffix list, so
 * hosts under one shared suffix are refused; add the list if that is ever needed.
 */
function isSeparateSite(gameHost: string, otherHost: string): boolean {
  const site = (host: string) =>
    /^[\d.]+$/.test(host) ? host : host.split('.').slice(-2).join('.')
  return site(gameHost) !== site(otherHost)
}

/** Returns the usable game origin, or null so that callers fail closed. */
export function isolatedOrigin(
  value: string | undefined,
  others: string[]
): string | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
  // URL accepts "*" in a host name, which a content policy would read as a wildcard.
  if (!/^[a-z0-9.-]+$/.test(url.hostname)) return null
  if (url.origin !== value || (url.protocol !== 'https:' && !loopback)) return null
  const separate = others.every(
    (other) => URL.canParse(other) && isSeparateSite(url.hostname, new URL(other).hostname)
  )
  return separate ? value : null
}

/** Where the drafts that can be changed are served, or null when it is missing or on the site of Studio. */
export const separateOrigin = (env: { GAME_ORIGIN?: string; CORS_ORIGIN: string }) =>
  isolatedOrigin(env.GAME_ORIGIN, env.CORS_ORIGIN.split(',').map((item) => item.trim()))
