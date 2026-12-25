import { describe, expect, test } from 'vitest'
import {
  ANIFY_ASSET_CDN_BASE_URL,
  normalizeAnifyAssetUrl,
  resolveAnifyAssetUrl,
} from './asset-url'

describe('Anify asset URL helpers', () => {
  test('keeps absolute HTTP and non-R2 app-relative URLs unchanged', () => {
    expect(resolveAnifyAssetUrl('https://example.com/icon.png')).toBe(
      'https://example.com/icon.png'
    )
    expect(resolveAnifyAssetUrl('/icons/icon.png')).toBe('/icons/icon.png')
  })

  test('resolves repository-relative image paths through the assets CDN', () => {
    expect(resolveAnifyAssetUrl('anthromyth/img/items/初级治疗药水.png')).toBe(
      `${ANIFY_ASSET_CDN_BASE_URL}/anthromyth/img/items/%E5%88%9D%E7%BA%A7%E6%B2%BB%E7%96%97%E8%8D%AF%E6%B0%B4.png`
    )
  })

  test('preserves non-URL icon keys and emoji', () => {
    expect(resolveAnifyAssetUrl('town')).toBeNull()
    expect(resolveAnifyAssetUrl('📜')).toBeNull()
    expect(normalizeAnifyAssetUrl(' town ')).toBe('town')
  })

  test('does not resolve paths that escape the asset root', () => {
    expect(resolveAnifyAssetUrl('../private/icon.png')).toBeNull()
  })
})

test('previews runtime-relative R2 images through Engine while preserving portable metadata URLs', () => {
  expect(resolveAnifyAssetUrl('/r2/gs/shared.png')).toBe(
    'https://api.preview.anify.ai/r2/gs/shared.png'
  )
  expect(normalizeAnifyAssetUrl(' /r2/gs/shared.png ')).toBe(
    '/r2/gs/shared.png'
  )
})
