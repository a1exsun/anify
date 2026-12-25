import { describe, expect, it } from 'vitest'
import {
  framePolicy,
  gameOrigin,
  isPreviewUrl,
  sceneEditorBaseUrl,
} from './frame-policy'

const GAME = 'https://games.example'
const production = {
  DEV: false,
  VITE_FIREBASE_AUTH_DOMAIN: 'project.firebaseapp.com',
}

it('allows only sign-in and the scene editor until a game site is configured', () => {
  expect(framePolicy(production)).toBe(
    'frame-src https://project.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://anify-web-preview.invalid'
  )
  for (const VITE_GAME_ORIGIN of [undefined, '', ' ']) {
    expect(gameOrigin({ ...production, VITE_GAME_ORIGIN })).toBeNull()
  }
})

it('adds exactly the configured game site and scene editor', () => {
  const config = {
    ...production,
    VITE_GAME_ORIGIN: GAME,
    VITE_SCENE_EDITOR_URL: 'https://editor.test/path/',
  }
  expect(sceneEditorBaseUrl(config)).toBe('https://editor.test/path')
  expect(framePolicy(config)).toMatch(
    /recaptcha\/ https:\/\/editor\.test https:\/\/games\.example$/
  )
  expect(
    gameOrigin({ DEV: true, VITE_GAME_ORIGIN: 'http://127.0.0.1:8790' })
  ).toBe('http://127.0.0.1:8790')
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
  'https://games.anify.ai',
  'https://games.example.workers.dev',
  'https://other.firebaseapp.com',
  'http://localhost:9000',
])('refuses to build with the game site %s', (VITE_GAME_ORIGIN) => {
  const DEV = VITE_GAME_ORIGIN.includes('localhost')
  const config = {
    ...production,
    ...(DEV
      ? {}
      : { VITE_SCENE_EDITOR_URL: 'https://web.example.workers.dev' }),
    DEV,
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
