import type { AppLanguage } from '../i18n/types.ts';
import {
  EXIT_MESSAGE,
  GameHostError,
  PAUSE_MESSAGE,
  READY_MESSAGE,
  RESUME_MESSAGE,
  START_MESSAGE,
  isProtocolMessage,
} from './contract.ts';
import { CHOOSE_MESSAGE, parseShow, parseStage, PICK_MESSAGE, type Show, type Stage } from './stage.ts';

const READY_TIMEOUT_MS = 15_000;
const MAX_MESSAGES_PER_SECOND = 30;

interface ConnectGameOptions {
  frame: Pick<HTMLIFrameElement, 'contentWindow' | 'addEventListener' | 'removeEventListener'>;
  hostWindow: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  /** Told to the game at the start. A later change of the page does not reach it. */
  language: AppLanguage;
  onStart: () => void;
  /** The game only asks to exit; its frame and port stay alive until the host disposes them. */
  onExitRequest: () => void;
  /** The game wants to be played at the table of the scene. Called at most once, before every show. */
  onStage: (stage: Stage) => void;
  onShow: (show: Show) => void;
  /** Called at most once, after every listener and the port are released. */
  onFail: (error: GameHostError) => void;
}

export interface GameConnection {
  setPaused: (paused: boolean) => void;
  /** The player chose a piece on the table. */
  pick: (id: string) => void;
  /** The player pressed a button of the page. */
  choose: (id: string) => void;
  dispose: () => void;
}

/** Binds one iframe instance to one port. */
export function connectGame({ frame, hostWindow, language, onStart, onExitRequest, onStage, onShow, onFail }: ConnectGameOptions): GameConnection {
  let port: MessagePort | null = null;
  let loads = 0;
  let paused = false;
  let disposed = false;
  let messages = 0;
  let stage: ReturnType<typeof parseStage> = null;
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
    if (!isProtocolMessage(event.data, READY_MESSAGE) || event.ports.length !== 1) return;
    if (port) {
      event.ports[0].close();
      fail(new GameHostError('protocol'));
      return;
    }
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (isFlooding()) return;
      if (isProtocolMessage(data, EXIT_MESSAGE)) return onExitRequest();
      try {
        const next = parseStage(data);
        if (next) {
          if (stage) throw new Error('stage may be sent only once');
          stage = next;
          return onStage({ model: next.model, seats: next.seats });
        }
        const show = stage && parseShow(data, stage);
        if (show) onShow(show);
      } catch (error) {
        // The author of the game reads this in the console.
        console.warn('[game-host] The game sent a wrong message:', error);
        fail(new GameHostError('protocol', { cause: error }));
      }
    };
    port.onmessageerror = () => fail(new GameHostError('protocol'));
    // Browsers that report it reveal a document that navigated away before its first load event.
    port.addEventListener('close', handleDisconnect);
    clearTimeout(timer);
    port.postMessage({ type: START_MESSAGE, v: 1, language });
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
    pick: (id) => port?.postMessage({ type: PICK_MESSAGE, v: 1, id }),
    choose: (id) => port?.postMessage({ type: CHOOSE_MESSAGE, v: 1, id }),
    dispose,
  };
}
