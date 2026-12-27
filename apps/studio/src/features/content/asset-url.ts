export const ASSET_HINT =
  '请填写以单个 / 开头的路径（如 /r2/…），网站不显示其他网站的图片。Enter a path that starts with a single / (such as /r2/…). The website shows no pictures of other sites.'

/** A picture, an icon that may also be an emoji or a word, or the JSON file of a Live2D figure. */
export type AssetKind = 'image' | 'icon' | 'rig'

/** Whether this is a path of the website, which also serves /r2/. */
export function isAssetPath(value: string): boolean {
  return /^\/(?!\/)[^\\\p{Cc}]+$/u.test(value)
}

export function isWrongAsset(input: string, kind: AssetKind): boolean {
  const value = input.trim()
  if (!value) return false
  if (isAssetPath(value))
    return kind === 'rig' && !/^\S+\.json(?:[?#]\S*)?$/i.test(value)
  return (
    kind !== 'icon' ||
    /[/\\]|\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i.test(value)
  )
}
