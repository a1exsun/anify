// Every page Studio may embed.

type FrameConfig = {
  VITE_AUTH_EMULATOR?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  DEV: boolean
}

export function framePolicy(config: FrameConfig): string {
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
  ].join(' ')
}

/** The `_headers` file. It also forbids every site to embed Studio, which browsers ignore in a meta tag. */
export const headersFile = (policy: string) =>
  `/*\n  Content-Security-Policy: ${policy}; frame-ancestors 'none'\n`
