import { expect, test } from 'vitest'
import { isWrongAsset, resolveAnifyAssetUrl } from './asset-url'

test('shows a path from the website and a complete address as it is', () => {
  expect(resolveAnifyAssetUrl(' /r2/web/v1/worlds/初级.png ')).toBe(
    'https://preview.anify.ai/r2/web/v1/worlds/初级.png'
  )
  expect(resolveAnifyAssetUrl('/worlds/anthromyth/cover.png')).toBe(
    'https://preview.anify.ai/worlds/anthromyth/cover.png'
  )
  expect(resolveAnifyAssetUrl('https://example.com/icon.png')).toBe(
    'https://example.com/icon.png'
  )
  for (const value of ['', '📜', 'town', 'anthromyth/a.png', '//a.png'])
    expect(resolveAnifyAssetUrl(value), value).toBeNull()
})

test('finds what is neither a path from the root nor a complete address', () => {
  for (const value of ['', '/r2/a.png', '/a.png', 'https://example.com/a'])
    for (const kind of ['image', 'icon'] as const)
      expect([value, kind, isWrongAsset(value, kind)]).toEqual([
        value,
        kind,
        false,
      ])
  for (const value of [
    'a.png',
    'anthromyth/img/a.png',
    '../a.png',
    '/',
    '//evil.test/a.png',
    '/\\evil.test/a.png',
    '/worlds\\a.png',
    '/\t/evil.test/a.png',
    'ftp://evil.test/a.png',
    'data:image/png;base64,AA',
    'https://',
  ])
    for (const kind of ['image', 'icon', 'rig'] as const)
      expect([value, kind, isWrongAsset(value, kind)]).toEqual([
        value,
        kind,
        true,
      ])
  // An icon may be an emoji or a word, a picture may not.
  for (const value of ['📜', 'town'])
    expect([isWrongAsset(value, 'icon'), isWrongAsset(value, 'image')]).toEqual(
      [false, true]
    )
  expect(isWrongAsset('/r2/lyra/rig.json?v=2', 'rig')).toBe(false)
  for (const value of ['/r2/lyra.png', '/r2/a b/rig.json', 'lyra/rig.json'])
    expect(isWrongAsset(value, 'rig'), value).toBe(true)
})
