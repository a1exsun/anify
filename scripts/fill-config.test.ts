import assert from 'node:assert/strict'
import test from 'node:test'
import { fillConfig } from './fill-config.ts'

test('every placeholder is filled, and all missing settings are named at once', () => {
  assert.equal(fillConfig('"https://${WEB_HOST}/${ID}${ID}"', { WEB_HOST: 'web.example', ID: '$&' }), '"https://web.example/$&$&"')
  assert.throws(() => fillConfig('${WEB_HOST} ${ID} ${OTHER}', { WEB_HOST: '', ID: ' ', OTHER: 'x' }), /settings: WEB_HOST, ID\./)
})
