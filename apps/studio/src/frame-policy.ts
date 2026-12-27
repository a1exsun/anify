import { isolatedOrigin } from '../shared/isolated-origin.ts'

// Every page Studio may embed. The list comes only from this file and the build
// configuration, never from an uploaded package or a launch response.

type FrameConfig = {
  VITE_AUTH_EMULATOR?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_GAME_ORIGIN?: string
  VITE_STUDIO_API_URL?: string
  VITE_WEB_ORIGIN?: string
  DEV: boolean
}

/** The site that may run games, or null when private play has to stay off. */
export function gameOrigin(config: FrameConfig): string | null {
  return isolatedOrigin(config.VITE_GAME_ORIGIN?.trim(), [
    `https://${config.VITE_FIREBASE_AUTH_DOMAIN}`,
    ...(config.VITE_STUDIO_API_URL ? [config.VITE_STUDIO_API_URL] : []),
    ...(config.VITE_WEB_ORIGIN ? [config.VITE_WEB_ORIGIN] : []),
  ])
}

export function framePolicy(config: FrameConfig): string {
  const game = gameOrigin(config)
  if (config.VITE_GAME_ORIGIN?.trim() && !game) {
    throw new Error(
      'VITE_GAME_ORIGIN must be an exact HTTPS origin on a separate site from Studio, Web and sign-in'
    )
  }
  return [
    'frame-src',
    // Firebase popup sign-in and the reCAPTCHA check it may show.
    `https://${config.VITE_FIREBASE_AUTH_DOMAIN}`,
    'https://www.google.com/recaptcha/',
    'https://recaptcha.google.com/recaptcha/',
    // The local start signs in there. No build allows it.
    ...(config.DEV && config.VITE_AUTH_EMULATOR
      ? [config.VITE_AUTH_EMULATOR]
      : []),
    ...(game ? [game] : []),
  ].join(' ')
}

/** The `_headers` file. It also forbids every site to embed Studio, which browsers ignore in a meta tag. */
export const headersFile = (policy: string) =>
  `/*\n  Content-Security-Policy: ${policy}; frame-ancestors 'none'\n`

/** Accepts only an author ticket on the configured game site. */
export function isPreviewUrl(url: unknown, game: string): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith(`${game}/author/`) &&
    /^[A-Za-z0-9._-]+\/[0-9a-f]{64}\/index\.html$/.test(
      url.slice(`${game}/author/`.length)
    ) &&
    new URL(url).href === url
  )
}
