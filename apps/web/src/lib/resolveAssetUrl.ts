const COMPLETE_URL = /^(?:[a-z]+:|\/)/i;

/** The address of a picture of a world. A path always starts at the origin, never at the current page. */
export function resolveAssetUrl(input?: string): string | undefined {
  const value = input?.trim();
  if (!value) return undefined;
  return COMPLETE_URL.test(value) ? value : `/${value}`;
}
