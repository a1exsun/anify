import test from 'node:test'
import assert from 'node:assert/strict'
import { render } from './hourly.mjs'

test('hourly snapshot is self-contained and cannot inject commit titles as markup', () => {
  const page = render({ commits: [{ title: '</script><script>alert(1)</script>' }], runs: [] })
  assert.equal(page.match(/<script>/g)?.length, 1)
  assert.ok(!page.includes('/*SNAPSHOT*/'))
  assert.ok(!page.includes('src="http'))
})
test('a public task needs a commit and a local result needs evidence', () => {
  for (const row of [['x','公开',''], ['x','本机'], ['x','公开','not a hash'], ['x','已上线']]) {
    assert.throws(() => render({}, {groups: {test: [row]}}), /Invalid milestone/)
  }
})
