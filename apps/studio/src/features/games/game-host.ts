type GameHostEvents = { onStart: () => void; onExit: () => void }

/**
 * Host side of the v1 game protocol. The game has an opaque origin, so its window
 * identifies it. Exactly one ready message with one port is accepted.
 */
export function hostGame(
  gameWindow: () => MessageEventSource | null | undefined,
  { onStart, onExit }: GameHostEvents
): () => void {
  let port: MessagePort | undefined
  const receive = (event: MessageEvent) => {
    if (
      port ||
      !event.source ||
      event.source !== gameWindow() ||
      event.origin !== 'null' ||
      event.data?.type !== 'anify.game.ready' ||
      event.data.v !== 1 ||
      event.ports.length !== 1
    ) {
      return
    }
    port = event.ports[0]
    port.onmessage = ({ data }) => {
      if (data?.type === 'anify.game.exit' && data.v === 1) onExit()
    }
    port.postMessage({ type: 'anify.game.start', v: 1 })
    onStart()
  }
  window.addEventListener('message', receive)
  return () => {
    window.removeEventListener('message', receive)
    port?.close()
  }
}
