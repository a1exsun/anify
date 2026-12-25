import { afterEach, expect, it, vi } from 'vitest'
import { studioApi } from './studio-api'

vi.mock('@/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'test-token' } },
}))
afterEach(() => vi.unstubAllGlobals())

it('preserves actionable server validation issues in the displayed error', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json(
        {
          error: 'World content validation failed',
          issues: [
            'zh.items.potion: Stackable cannot be disabled once enabled.',
            'en.items.potion: Stackable cannot be disabled once enabled.',
          ],
        },
        { status: 400 }
      )
    )
  )
  await expect(studioApi('/api/worlds/test/source')).rejects.toThrow(
    'World content validation failed\nzh.items.potion: Stackable cannot be disabled once enabled.\nen.items.potion: Stackable cannot be disabled once enabled.'
  )
})

it('keeps errors without validation issues readable', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: 'World not found' }, { status: 404 })
      )
  )
  await expect(studioApi('/api/worlds/test/source')).rejects.toThrow(
    'World not found'
  )
})

it('leaves the content type of an uploaded form to the browser', async () => {
  const fetch = vi.fn().mockImplementation(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  await studioApi('/api/game-packages', {
    method: 'POST',
    body: new FormData(),
  })
  await studioApi('/api/worlds', { method: 'POST', body: '{}' })
  expect(fetch.mock.calls.map(([, init]) => init.headers)).toEqual([
    { Authorization: 'Bearer test-token' },
    { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
  ])
})

it('explains a lost connection instead of repeating the words of the browser', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
  )
  await expect(studioApi('/api/worlds')).rejects.toThrow(
    'Studio cannot be reached. Check your connection.'
  )
})
