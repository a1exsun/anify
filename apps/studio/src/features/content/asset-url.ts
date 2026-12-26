export const ASSET_HINT =
  '请填写以单个 / 开头的路径（如 /r2/…），网站不显示其他网站的图片。Enter a path that starts with a single / (such as /r2/…). The website shows no pictures of other sites.'

/** A picture, an icon that may also be an emoji or a word, or the JSON file of a Live2D figure. */
export type AssetKind = 'image' | 'icon' | 'rig'

/** The address that shows this file of the website, which also serves /r2/, in Studio. */
export function resolveAnifyAssetUrl(input: string): string | null {
  const value = input.trim()
  return /^\/(?!\/)[^\\\p{Cc}]+$/u.test(value)
    ? `https://preview.anify.ai${value}`
    : null
}

export function isWrongAsset(input: string, kind: AssetKind): boolean {
  const value = input.trim()
  if (!value) return false
  if (resolveAnifyAssetUrl(value))
    return kind === 'rig' && !/^\S+\.json(?:[?#]\S*)?$/i.test(value)
  return (
    kind !== 'icon' ||
    /[/\\]|\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i.test(value)
  )
}
