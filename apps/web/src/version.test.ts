import assert from 'node:assert/strict'
import test from 'node:test'
import { parseVersion, sameBuild } from './version.ts'

const valid = { version: '0.1.0', commit: 'a'.repeat(40), dirty: false }

test('accepts a complete version file and drops unknown fields', () => {
  assert.deepEqual(parseVersion({ ...valid, extra: 1 }), valid)
  assert.equal(parseVersion({ ...valid, commit: 'unknown' }).commit, 'unknown')
})

test('rejects missing, mistyped and malformed fields', () => {
  for (const bad of [null, [], 'x', {}, { ...valid, version: '1' }, { ...valid, commit: 'abc' },
    { ...valid, dirty: 'false' }, { version: valid.version, commit: valid.commit }]) {
    assert.throws(() => parseVersion(bad), /Invalid version file/)
  }
})

test('any difference means another build', () => {
  assert.ok(sameBuild(valid, { ...valid }))
  assert.ok(!sameBuild(valid, { ...valid, commit: 'b'.repeat(40) }))
  assert.ok(!sameBuild(valid, { ...valid, version: '0.2.0' }))
  assert.ok(!sameBuild(valid, { ...valid, dirty: true }))
})
