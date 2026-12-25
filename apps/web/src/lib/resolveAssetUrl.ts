const ABSOLUTE_URL_PATTERN = /^(?:[a-z]+:)?\/\//i;

/**
 * Resolve world asset URLs so `/worlds/...` works even when web and API run on different origins.
 */
export function resolveAssetUrl(input?: string): string | undefined {
  if (!input) return undefined;

  const value = input.trim();
  if (!value) return undefined;

  if (ABSOLUTE_URL_PATTERN.test(value) || value.startsWith('data:') || value.startsWith('blob:')) {
    return value;
  }

  const normalizedPath = value.startsWith('/') ? value : `/${value}`;

  const worldAssetBaseUrl = import.meta.env.VITE_WORLD_ASSET_BASE_URL?.trim();
  if (worldAssetBaseUrl) {
    return `${worldAssetBaseUrl.replace(/\/$/, '')}${normalizedPath}`;
  }

  return normalizedPath;
}
