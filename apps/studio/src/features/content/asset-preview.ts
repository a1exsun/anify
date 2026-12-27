import { isAssetPath } from '@anify/module-contract'

/** The address that shows this file of the website in Studio. Not in asset-url.ts, which the Worker reads too. */
export function resolveAnifyAssetUrl(input: string): string | null {
  const value = input.trim()
  return isAssetPath(value) ? import.meta.env.VITE_WEB_ORIGIN + value : null
}
