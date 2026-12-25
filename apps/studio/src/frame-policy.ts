import { isolatedOrigin } from '../shared/isolated-origin'

// Every page Studio may embed. The list comes only from this file and the build
// configuration, never from an uploaded package or a launch response.

export type FrameConfig = {
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_GAME_ORIGIN?: string
  VITE_SCENE_EDITOR_URL?: string
  VITE_STUDIO_API_URL?: string
  DEV: boolean
}

export function sceneEditorBaseUrl(config: FrameConfig): string {
  const url =
    config.VITE_SCENE_EDITOR_URL?.trim() ||
    (config.DEV ? 'http://localhost:5173' : 'https://anify-web-preview.invalid')
  return url.replace(/\/$/, '')
}

/** The site that may run games, or null when private play has to stay off. */
export function gameOrigin(config: FrameConfig): string | null {
  return isolatedOrigin(config.VITE_GAME_ORIGIN?.trim(), [
    `https://${config.VITE_FIREBASE_AUTH_DOMAIN}`,
    'https://studio.anify.ai',
    sceneEditorBaseUrl(config),
    ...(config.VITE_STUDIO_API_URL ? [config.VITE_STUDIO_API_URL] : []),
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
    // Firebase popup sign-in and the phone sign-in check.
    `https://${config.VITE_FIREBASE_AUTH_DOMAIN}`,
    'https://www.google.com/recaptcha/',
    'https://recaptcha.google.com/recaptcha/',
    new URL(sceneEditorBaseUrl(config)).origin,
    ...(game ? [game] : []),
  ].join(' ')
}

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
