import { expect, test } from 'vitest'
import { safeRedirect } from './safe-redirect'

test('only paths of this site are followed after signing in', () => {
  expect(safeRedirect('/content?dimension=campaigns')).toBe(
    '/content?dimension=campaigns'
  )
  for (const value of [
    undefined,
    'https://example.com',
    '//example.com',
    '/\\example.com',
    'javascript:alert(1)',
  ])
    expect(safeRedirect(value)).toBe('/')
})
