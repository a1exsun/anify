import { afterEach, expect, it, vi } from 'vitest'
import { hostGame } from './game-host'

afterEach(() => vi.unstubAllGlobals())

function fixture() {
  const target = new EventTarget()
  vi.stubGlobal('window', target)
  const game = {} as Window
  const events = { onStart: vi.fn(), onExit: vi.fn() }
  const stop = hostGame(() => game, events)
  const ready = (change: Record<string, unknown> = {}) => {
    const { port1, port2 } = new MessageChannel()
    const received: unknown[] = []
    port1.onmessage = ({ data }) => received.push(data)
    target.dispatchEvent(
      Object.assign(new Event('message'), {
        source: game,
        origin: 'null',
        data: { type: 'anify.game.ready', v: 1 },
        ports: [port2],
        ...change,
      })
    )
    return { port: port1, received }
  }
  return { events, ready, stop }
}

it('starts the first ready game once and reports its exit', async () => {
  const { events, ready, stop } = fixture()
  const first = ready()
  const second = ready()
  await vi.waitFor(() =>
    expect(first.received).toEqual([{ type: 'anify.game.start', v: 1 }])
  )
  expect(events.onStart).toHaveBeenCalledOnce()
  first.port.postMessage({ type: 'anify.game.exit', v: 2 })
  first.port.postMessage({ type: 'anify.game.exit', v: 1 })
  await vi.waitFor(() => expect(events.onExit).toHaveBeenCalledOnce())
  expect(second.received).toEqual([])
  stop()
  first.port.close()
  second.port.close()
})

it.each([
  ['another window', { source: {} }],
  ['a missing window', { source: null }],
  ['a page with a real origin', { origin: 'https://evil.test' }],
  ['another message', { data: { type: 'anify.game.exit', v: 1 } }],
  ['another protocol version', { data: { type: 'anify.game.ready', v: 2 } }],
  ['no data', { data: null }],
  ['no port', { ports: [] }],
])('ignores %s', (_label, change) => {
  const { events, ready, stop } = fixture()
  ready(change).port.close()
  expect(events.onStart).not.toHaveBeenCalled()
  stop()
})
