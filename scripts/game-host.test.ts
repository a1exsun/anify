import assert from 'node:assert/strict'
import test from 'node:test'
import { ADVENTURE_POINT, parseGameOrigins, parseGamePoints, parseEntryUrl } from '../apps/home/src/game-host/contract.ts'

import { connectGame } from '../apps/home/src/game-host/handshake.ts'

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

test('a sandboxed game starts once, pauses, resumes and requests exit through its own port', { timeout: 3000 }, async (t) => {
  const hostWindow = new EventTarget()
  const frame = Object.assign(new EventTarget(), { contentWindow: {} as Window })
  const { port1, port2 } = new MessageChannel()
  const messages: string[] = []
  let resolve!: () => void, reject!: (reason: unknown) => void
  const exited = new Promise<void>((yes, no) => { resolve = yes; reject = no })
  port2.onmessage = ({ data }) => {
    messages.push(data.type)
    if (data.type === 'anify.game.resume') port2.postMessage({ type: 'anify.game.exit', v: 1 })
  }
  let starts = 0
  const connection = connectGame({
    frame, hostWindow, onStart: () => { starts++ }, onExitRequest: resolve, onFail: reject,
  })
  t.after(() => { connection.dispose(); port2.close() })
  function ready(origin: string) {
    hostWindow.dispatchEvent(Object.assign(new Event('message'), {
      source: frame.contentWindow, origin, ports: [port1], data: { type: 'anify.game.ready', v: 1 },
    }))
  }
  ready(host)
  assert.equal(starts, 0)
  ready('null')
  assert.equal(starts, 1)
  connection.setPaused(true)
  connection.setPaused(true)
  connection.setPaused(false)
  await exited
  assert.deepEqual(messages, ['anify.game.start', 'anify.game.pause', 'anify.game.resume'])
})
