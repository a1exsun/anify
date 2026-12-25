import { afterEach, expect, it, vi } from 'vitest'

const studioApi = vi.hoisted(() => vi.fn())
vi.mock('@/api/studio-api', () => ({ studioApi }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  studioApi.mockReset()
})

async function load(origin: string) {
  vi.stubEnv('VITE_GAME_ORIGIN', origin)
  return import('./api')
}

it('asks for no ticket while no game site is configured', async () => {
  const { gamesApi, playOrigin } = await load('')
  expect(playOrigin).toBeNull()
  await expect(gamesApi.launch('game:x')).rejects.toThrow('not configured')
  expect(studioApi).not.toHaveBeenCalled()
})

it('opens only addresses on the configured site and never shows a refused one', async () => {
  const { gamesApi } = await load('https://games.example')
  const path = `author/ticket/${'0'.repeat(64)}/index.html`
  studioApi.mockResolvedValueOnce({ entryUrl: `https://games.example/${path}` })
  expect(await gamesApi.launch('game:x')).toBe(`https://games.example/${path}`)
  studioApi.mockResolvedValueOnce({ entryUrl: `https://evil.test/${path}` })
  const error = await gamesApi.launch('game:x').catch((reason) => reason)
  expect(error.message).toBe('The game is not on the configured game site')
})
