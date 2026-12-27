import { describe, expect, it } from 'vitest'
import {
  framePolicy,
  gameOrigin,
  headersFile,
  isPreviewUrl,
} from './frame-policy'

const GAME = 'https://games.example'
const production = {
  DEV: false,
  VITE_FIREBASE_AUTH_DOMAIN: 'project.firebaseapp.com',
}

it('allows only sign-in until a game site is configured', () => {
  expect(framePolicy(production)).toBe(
    'frame-src https://project.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/'
  )
  for (const VITE_GAME_ORIGIN of [undefined, '', ' ']) {
    expect(gameOrigin({ ...production, VITE_GAME_ORIGIN })).toBeNull()
  }
})

it('allows the login emulator only in the local start', () => {
  const VITE_AUTH_EMULATOR = 'http://localhost:5175'
  const local = { ...production, VITE_AUTH_EMULATOR, DEV: true }
  expect(framePolicy(local)).toContain(VITE_AUTH_EMULATOR)
  expect(framePolicy({ ...local, DEV: false })).toBe(framePolicy(production))
})

it('lets no site embed Studio', () => {
  expect(headersFile(framePolicy(production))).toMatch(
    /^\/\*\n {2}Content-Security-Policy: frame-src .+; frame-ancestors 'none'\n$/
  )
})

it('adds exactly the configured game site', () => {
  expect(framePolicy({ ...production, VITE_GAME_ORIGIN: GAME })).toMatch(
    /recaptcha\/ https:\/\/games\.example$/
  )
  expect(
    gameOrigin({
      DEV: true,
      VITE_GAME_ORIGIN: 'http://127.0.0.1:5177',
      VITE_STUDIO_API_URL: 'http://localhost:5174',
    })
  ).toBe('http://127.0.0.1:5177')
})

it.each([
  '*',
  'https:',
  'https://*.games.example',
  `${GAME}/`,
  `${GAME}/x`,
  `${GAME} https://evil.test`,
  `${GAME}; script-src *`,
  'http://games.example',
  'https://games.example.workers.dev',
  'https://other.firebaseapp.com',
  'http://localhost:9000',
])('refuses to build with the game site %s', (VITE_GAME_ORIGIN) => {
  const config = {
    ...production,
    VITE_STUDIO_API_URL: VITE_GAME_ORIGIN.includes('localhost')
      ? 'http://localhost:5174'
      : 'https://studio.example.workers.dev',
    VITE_GAME_ORIGIN,
  }
  expect(gameOrigin(config)).toBeNull()
  expect(() => framePolicy(config)).toThrow('VITE_GAME_ORIGIN')
})

describe('preview addresses', () => {
  const path = `ticket.1-a_B/${'0'.repeat(64)}/index.html`

  it('accepts an author ticket on the configured site', () => {
    expect(isPreviewUrl(`${GAME}/author/${path}`, GAME)).toBe(true)
  })

  it.each([
    undefined,
    `https://evil.test/author/${path}`,
    `${GAME}.evil.test/author/${path}`,
    `https://games.example@evil.test/author/${path}`,
    `${GAME}/player/${path}`,
    `${GAME}/author/../${path}`,
    `${GAME}/author/${path}?next=x`,
    `${GAME}/author/${path}#x`,
    `javascript:alert(1)//${GAME}/author/${path}`,
  ])('refuses %s', (url) => {
    expect(isPreviewUrl(url, GAME)).toBe(false)
  })
})
