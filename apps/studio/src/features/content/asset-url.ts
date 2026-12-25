export const ANIFY_ASSET_CDN_BASE_URL =
  'https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev'

const IMAGE_FILE_PATTERN = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i

function encodeAssetPath(path: string): string {
  const [pathname, suffix = ''] = path.split(/(?=[?#])/, 2)
  const encodedPath = pathname
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  return `${encodedPath}${suffix}`
}

type AssetKind = 'image' | 'rig'

const RIG_FILE_PATTERN = /\.json(?:[?#].*)?$/i
const URI_SCHEME_PATTERN = /^[a-z][a-z\d+.-]*:/i
const HTTPS_URL_PATTERN = /^https?:\/\//i

export function resolveAnifyAssetUrl(
  input: string,
  kind: AssetKind = 'image'
): string | null {
  const value = input.trim()
  if (!value) return null
  if (kind === 'rig') {
    if (
      !RIG_FILE_PATTERN.test(value) ||
      /[\s\\]/.test(value) ||
      value.startsWith('//')
    )
      return null
    if (URI_SCHEME_PATTERN.test(value) && !HTTPS_URL_PATTERN.test(value))
      return null
  }
  if (value.startsWith('/r2/')) return `https://api.preview.anify.ai${value}`
  if (HTTPS_URL_PATTERN.test(value) || value.startsWith('/')) return value
  if (kind === 'image' && !IMAGE_FILE_PATTERN.test(value)) return null

  const normalizedPath = value.replace(/^(?:\.\/)+/, '')
  if (
    !normalizedPath ||
    normalizedPath.split('/').some((segment) => segment === '..')
  )
    return null

  return `${ANIFY_ASSET_CDN_BASE_URL}/${encodeAssetPath(normalizedPath)}`
}

export function normalizeAnifyAssetUrl(
  input: string,
  kind: AssetKind = 'image'
): string {
  const value = input.trim()
  if (value.startsWith('/r2/')) return value
  return resolveAnifyAssetUrl(value, kind) ?? value
}
