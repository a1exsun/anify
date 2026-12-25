import {
  EXIT_MESSAGE,
  GameHostError,
  PAUSE_MESSAGE,
  READY_MESSAGE,
  RESUME_MESSAGE,
  START_MESSAGE,
  isProtocolMessage,
} from './contract.ts';

const READY_TIMEOUT_MS = 15_000;
const MAX_MESSAGES_PER_SECOND = 30;

interface ConnectGameOptions {
  frame: Pick<HTMLIFrameElement, 'contentWindow' | 'addEventListener' | 'removeEventListener'>;
  hostWindow: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  onStart: () => void;
  /** The game only asks to exit; its frame and port stay alive until the host disposes them. */
  onExitRequest: () => void;
  /** Called at most once, after every listener and the port are released. */
  onFail: (error: GameHostError) => void;
}

export interface GameConnection {
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

/** Binds one iframe instance to one port. */
export function connectGame({ frame, hostWindow, onStart, onExitRequest, onFail }: ConnectGameOptions): GameConnection {
  let port: MessagePort | null = null;
  let loads = 0;
  let paused = false;
  let disposed = false;
  let messages = 0;
  let windowStartedAt = 0;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer);
    hostWindow.removeEventListener('message', handleMessage);
    frame.removeEventListener('load', handleLoad);
    if (port) {
      port.onmessage = null;
      port.onmessageerror = null;
      port.removeEventListener('close', handleDisconnect);
      port.close();
    }
  };
  const fail = (error: GameHostError) => {
    if (disposed) return;
    dispose();
    onFail(error);
  };
  const isFlooding = () => {
    const now = performance.now();
    if (now - windowStartedAt >= 1000) {
      windowStartedAt = now;
      messages = 0;
    }
    messages += 1;
    if (messages <= MAX_MESSAGES_PER_SECOND) return false;
    fail(new GameHostError('protocol'));
    return true;
  };
  const handleDisconnect = () => fail(new GameHostError('disconnected'));
  const handleLoad = () => {
    loads += 1;
    if (loads > 1) fail(new GameHostError('navigation'));
  };
  const handleMessage = (event: MessageEvent) => {
    // A detached frame has a null contentWindow, which must never match a null source.
    if (!event.source || event.source !== frame.contentWindow || event.origin !== 'null') return;
    if (isFlooding()) return;
    const [incoming] = event.ports;
    if (!isProtocolMessage(event.data, READY_MESSAGE) || event.ports.length !== 1 || !incoming) return;
    if (port) {
      incoming.close();
      fail(new GameHostError('protocol'));
      return;
    }
    port = incoming;
    port.onmessage = ({ data }) => {
      if (!isFlooding() && isProtocolMessage(data, EXIT_MESSAGE)) onExitRequest();
    };
    port.onmessageerror = () => fail(new GameHostError('protocol'));
    // Browsers that report it reveal a document that navigated away before its first load event.
    port.addEventListener('close', handleDisconnect);
    clearTimeout(timer);
    port.postMessage({ type: START_MESSAGE, v: 1 });
    onStart();
  };

  const timer = setTimeout(() => fail(new GameHostError('timeout')), READY_TIMEOUT_MS);
  hostWindow.addEventListener('message', handleMessage);
  frame.addEventListener('load', handleLoad);

  return {
    setPaused: (next) => {
      if (!port || disposed || paused === next) return;
      paused = next;
      port.postMessage({ type: next ? PAUSE_MESSAGE : RESUME_MESSAGE, v: 1 });
    },
    dispose,
  };
}
