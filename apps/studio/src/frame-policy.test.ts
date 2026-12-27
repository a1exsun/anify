import { expect, it } from 'vitest'
import { framePolicy, headersFile } from './frame-policy'

const production = {
  DEV: false,
  VITE_FIREBASE_AUTH_DOMAIN: 'project.firebaseapp.com',
}

it('allows only sign-in', () => {
  expect(framePolicy(production)).toBe(
    'frame-src https://project.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/'
  )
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
