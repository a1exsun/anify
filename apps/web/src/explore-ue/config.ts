/** The apartment is a single build setting, never selected by save or URL parameters. */
export function parseUeSceneUrl(value?: string): string | undefined {
  if (!value) return undefined;
  if (URL.canParse(value)) {
    const url = new URL(value);
    const secure = url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
    if (secure && url.href === value && !url.username && !url.password && !value.includes('#') && !value.includes(',')) return value;
  }
  throw new Error('Invalid VITE_UE_SCENE_URL');
}

export function apartmentIssue(url: string | undefined, origin: string, isolated: boolean, gpu: boolean) {
  if (!url) return 'unconfigured';
  if (new URL(url).origin === origin || !isolated) return 'isolation';
  return gpu ? null : 'unsupported';
}

/** Firebase sign-in needs its opener and its own frame, which cross-origin isolation forbids. These stay separate documents. */
export function isLoginPath(pathname: string): boolean {
  return /^\/(login|register)(\/|$)/.test(pathname);
}
