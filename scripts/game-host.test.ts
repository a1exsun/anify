import assert from 'node:assert/strict'
import test from 'node:test'
import { ADVENTURE_POINT, parseGameOrigins, parseGamePoints, parseEntryUrl } from '../apps/home/src/game-host/contract.ts'

const game = 'https://game.example'
const host = 'https://town.example'
const id = 'a'.repeat(32)
const point = { pointId: 'game:' + id, kind: 'game', title: 'Arcade' }

test('the town lists each game once and reserves painting adventure for the host', () => {
  assert.deepEqual(parseGamePoints({ points: [point] }), [point])
  for (const points of [[point, point], [ADVENTURE_POINT], [{ ...point, title: ' ' }]]) {
    assert.throws(() => parseGamePoints({ points }), /invalid-response/)
  }
})

test('launches only the selected game on an isolated, allowed origin', () => {
  const origins = parseGameOrigins([host, game, 'http://game.example', 'http://localhost:4400'].join(','), host)
  assert.deepEqual(origins, [game, 'http://localhost:4400'])
  const ticket = [id, '00000000-0000-4000-8000-000000000000', '1', '1800000000', 'x'.repeat(43)].join('.')
  const url = game + '/player/' + ticket + '/' + 'b'.repeat(64) + '/index.html'
  const open = (entryUrl: string) => parseEntryUrl({ entryUrl }, origins, point.pointId)
  assert.equal(open(url), url)
  for (const other of [url.replace(game, host), url.replace(id, 'c'.repeat(32)), url + '?next=other', url + '#fragment']) {
    assert.throws(() => open(other), /invalid-response/)
  }
})
