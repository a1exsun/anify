import { isWrongAsset } from '@anify/module-contract'
import { expect, test, vi } from 'vitest'
import { resolveAnifyAssetUrl } from './asset-preview'

vi.stubEnv('VITE_WEB_ORIGIN', 'https://web.test')

test('shows a path from the website and nothing of another site', () => {
  expect(resolveAnifyAssetUrl(' /r2/web/v1/worlds/初级.png ')).toBe(
    'https://web.test/r2/web/v1/worlds/初级.png'
  )
  expect(resolveAnifyAssetUrl('/worlds/anthromyth/cover.png')).toBe(
    'https://web.test/worlds/anthromyth/cover.png'
  )
  for (const value of [
    'https://example.com/icon.png',
    '',
    '📜',
    'town',
    'anthromyth/a.png',
    '//a.png',
  ])
    expect(resolveAnifyAssetUrl(value), value).toBeNull()
})

test('finds what is no path from the root of the website', () => {
  for (const value of ['', '/r2/a.png', '/a.png'])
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
    'https://example.com/a.png',
    'http://example.com/a.png',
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
