import { afterEach, expect, it, vi } from 'vitest'
import { studioApi } from './studio-api'

vi.mock('@/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'test-token' } },
}))
afterEach(() => vi.unstubAllGlobals())

it.each([
  [{ error: 'World not found' }, 'World not found'],
  [
    { error: 'Not saved', issues: ['zh: Stackable', 'en: Stackable'] },
    'Not saved\nzh: Stackable\nen: Stackable',
  ],
])('shows the reasons of the server for %j', async (answer, message) => {
  vi.stubGlobal('fetch', async () => Response.json(answer, { status: 400 }))
  await expect(studioApi('/api/worlds/test/source')).rejects.toThrow(
    expect.objectContaining({ message })
  )
})

it('leaves the content type of an uploaded form to the browser', async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({})
  )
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
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await expect(studioApi('/api/worlds')).rejects.toThrow(
    'Studio cannot be reached. Check your connection.'
  )
})
