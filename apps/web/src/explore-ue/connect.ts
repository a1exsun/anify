import type { HostTable } from '../game-host/runtime.ts';
import type { Show } from '../game-host/stage.ts';
import type { AppLanguage } from '../i18n/types.ts';
import { isSceneReady, MAX_SCENE_POINTS, parseSceneMessage, SCENE_BRIDGE_VERSION, type HostToScene, type SceneAction, type SceneDevice, type SceneFailure, type SceneKey, type ScenePoint, type SceneProgress, type ScenePrompt, type SceneRoom } from './bridge.ts';
import type { SceneSettings } from './sceneSettings.ts';

export type SceneError = SceneFailure | 'timeout' | 'first-frame-timeout' | 'navigation' | 'protocol' | 'disconnected';

const READY_TIMEOUT_MS = 30_000;
const FIRST_FRAME_TIMEOUT_MS = 180_000;
/** The prompt moves with every frame, at most 120 times a second. */
const MAX_MESSAGES_PER_SECOND = 200;

interface ConnectSceneOptions {
  frame: Pick<HTMLIFrameElement, 'contentWindow' | 'addEventListener' | 'removeEventListener'>;
  hostWindow: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  sceneOrigin: string;
  anchorId: string | null;
  settings: SceneSettings;
  onProgress?: (progress: SceneProgress) => void;
  onConnected?: () => void;
  onPlayable: () => void;
  onActivate: (pointId: string) => void;
  onAnchor: (anchorId: string) => void;
  onDevice: (device: SceneDevice) => void;
  onPrompt: (prompt: ScenePrompt) => void;
  /** A key for the panel that covers the scene. */
  onButton: (key: SceneKey) => void;
  onMenu: () => void;
  onList: (kind: 'game' | 'room') => void;
  onSeated: () => void;
  /** Called at most once, after every listener, timer and the port are released. */
  onFail: (error: SceneError) => void;
}

export interface SceneConnection {
  setPoints: (points: ScenePoint[]) => void;
  setPaused: (paused: boolean) => void;
  setInsetTop: (top: number) => void;
  setLanguage: (language: AppLanguage) => void;
  setSound: (on: boolean) => void;
  setSettings: (settings: SceneSettings) => void;
  move: (x: number, y: number) => void;
  look: (x: number, y: number) => void;
  press: (key: SceneAction, down: boolean) => void;
  /** Without an answer: back to the start, out of the room, up from the computer. */
  go: (where: 'reset' | 'exit' | 'stand') => void;
  /** Has the scene use its door to a room of the list, which comes back as `onActivate`. */
  useDoor: (pointId: string) => void;
  /** Hands the model over, so the caller cannot use it afterwards. */
  openRoom: (room: Omit<SceneRoom, 'type' | 'v'>) => void;
  /** Seats the player at the table of a game until the returned function is called. */
  openTable: (table: HostTable) => () => void;
  show: (show: Show) => void;
  dispose: () => void;
}

/** Binds one UE iframe instance to one port. */
export function connectScene(options: ConnectSceneOptions): SceneConnection {
  const { frame, hostWindow, sceneOrigin, anchorId } = options;
  let port: MessagePort | null = null;
  let points: ScenePoint[] = [];
  let paused = false;
  let insetTop = 0;
  let language: AppLanguage = 'en';
  let sound = false;
  let settings = options.settings;
  let table: HostTable | null = null;
  let loads = 0;
  let disposed = false;
  let messages = 0;
  let windowStartedAt = 0;

  const send = (message: HostToScene, transfer: Transferable[] = []) => port?.postMessage(message, transfer);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer);
    hostWindow.removeEventListener('message', handleReady);
    frame.removeEventListener('load', handleLoad);
    if (port) {
      port.onmessage = null;
      port.onmessageerror = null;
      port.removeEventListener('close', handleClose);
      port.close();
      port = null;
    }
  };
  const fail = (error: SceneError) => {
    if (disposed) return;
    dispose();
    options.onFail(error);
  };
  const isFlooding = () => {
    const now = performance.now();
    if (now - windowStartedAt >= 1000) {
      windowStartedAt = now;
      messages = 0;
    }
    messages += 1;
    return messages > MAX_MESSAGES_PER_SECOND;
  };
  // Browsers that report it reveal a crashed or replaced document.
  const handleClose = () => fail('disconnected');
  const handleLoad = () => {
    loads += 1;
    if (loads > 1) fail('navigation');
  };
  const handleMessage = ({ data }: MessageEvent) => {
    if (isFlooding()) return fail('protocol');
    const message = parseSceneMessage(data);
    switch (message?.type) {
      case 'anify.scene.progress': return options.onProgress?.(message);
      case 'anify.scene.playable':
        clearTimeout(timer);
        return options.onPlayable();
      case 'anify.scene.anchor': return options.onAnchor(message.anchorId);
      case 'anify.scene.device': return options.onDevice(message.device);
      case 'anify.scene.prompt': return options.onPrompt(message);
      // The list is the only way up, so it waits behind whatever covers the scene.
      case 'anify.scene.seated': return options.onSeated();
      case 'anify.scene.menu': return paused ? undefined : options.onMenu();
      case 'anify.scene.list': return paused ? undefined : options.onList(message.kind);
      case 'anify.scene.failed': return fail(message.code);
      case 'anify.scene.staged': return table?.onReady(message.ok);
      case 'anify.scene.pick': return paused ? undefined : table?.onPick(message.id);
      // The question before leaving pauses the scene, and it has buttons too.
      case 'anify.scene.button': 
        if (!table) return options.onButton(message.key);
        return message.key === 'back' ? undefined : table.onButton(message.key);
      case 'anify.scene.leave': return paused ? undefined : table?.onLeave();
      case 'anify.scene.activate':
        // A message sent before UE saw the pause or a shorter list must not open anything.
        if (!paused && !table && points.some(({ pointId }) => pointId === message.pointId)) options.onActivate(message.pointId);
    }
  };
  const handleReady = (event: MessageEvent) => {
    // A detached frame has a null contentWindow, which must never match a null source.
    if (!event.source || event.source !== frame.contentWindow || event.origin !== sceneOrigin) return;
    if (!isSceneReady(event.data) || event.ports.length !== 1) return;
    if (port) {
      event.ports[0].close();
      return fail('protocol');
    }
    port = event.ports[0];
    port.addEventListener('close', handleClose);
    port.onmessageerror = () => fail('protocol');
    port.onmessage = handleMessage;
    clearTimeout(timer);
    timer = setTimeout(() => fail('first-frame-timeout'), FIRST_FRAME_TIMEOUT_MS);
    options.onConnected?.();
    send({ type: 'anify.scene.start', v: SCENE_BRIDGE_VERSION, points, anchorId });
    send({ type: 'anify.scene.insets', v: SCENE_BRIDGE_VERSION, top: insetTop });
    send({ type: 'anify.scene.language', v: SCENE_BRIDGE_VERSION, language });
    send({ type: 'anify.scene.settings', v: SCENE_BRIDGE_VERSION, settings });
    if (sound) send({ type: 'anify.scene.sound', v: SCENE_BRIDGE_VERSION, on: true });
    if (paused) send({ type: 'anify.scene.pause', v: SCENE_BRIDGE_VERSION });
  };

  let timer = setTimeout(() => fail('timeout'), READY_TIMEOUT_MS);
  hostWindow.addEventListener('message', handleReady);
  frame.addEventListener('load', handleLoad);

  return {
    setPoints: (next) => {
      points = next.slice(0, MAX_SCENE_POINTS);
      // The painting must remain reachable even if the game directory fills the bridge budget.
      const painting = next.find((point) => point.kind === 'adventure');
      if (painting && !points.includes(painting)) points[MAX_SCENE_POINTS - 1] = painting;
      send({ type: 'anify.scene.points', v: SCENE_BRIDGE_VERSION, points });
    },
    setPaused: (next) => {
      if (paused === next) return;
      paused = next;
      send({ type: next ? 'anify.scene.pause' : 'anify.scene.resume', v: SCENE_BRIDGE_VERSION });
    },
    setInsetTop: (next) => {
      if (insetTop === next) return;
      insetTop = next;
      send({ type: 'anify.scene.insets', v: SCENE_BRIDGE_VERSION, top: next });
    },
    setLanguage: (next) => {
      if (language === next) return;
      language = next;
      send({ type: 'anify.scene.language', v: SCENE_BRIDGE_VERSION, language });
    },
    setSound: (next) => {
      if (sound === next) return;
      sound = next;
      send({ type: 'anify.scene.sound', v: SCENE_BRIDGE_VERSION, on: next });
    },
    setSettings: (next) => {
      if (settings === next) return;
      settings = next;
      send({ type: 'anify.scene.settings', v: SCENE_BRIDGE_VERSION, settings });
    },
    move: (x, y) => send({ type: 'anify.scene.move', v: SCENE_BRIDGE_VERSION, x, y }),
    look: (x, y) => send({ type: 'anify.scene.look', v: SCENE_BRIDGE_VERSION, x, y }),
    press: (key, down) => send({ type: 'anify.scene.press', v: SCENE_BRIDGE_VERSION, key, down }),
    go: (where) => send({ type: `anify.scene.${where}`, v: SCENE_BRIDGE_VERSION }),
    useDoor: (pointId) => send({ type: 'anify.scene.open', v: SCENE_BRIDGE_VERSION, pointId }),
    openRoom: (room) => send({ type: 'anify.scene.room', v: SCENE_BRIDGE_VERSION, ...room }, room.model ? [room.model] : []),
    openTable: (next) => {
      table = next;
      const { pointId, model, seats } = next;
      send({ type: 'anify.scene.stage', v: SCENE_BRIDGE_VERSION, pointId, model, seats });
      return () => {
        table = null;
        send({ type: 'anify.scene.leave', v: SCENE_BRIDGE_VERSION });
      };
    },
    show: ({ ms, objects, seats, panel }) => send({
      type: 'anify.scene.show', v: SCENE_BRIDGE_VERSION, ms, seats,
      // Under a panel nothing can be chosen, and then the keys go to its buttons.
      objects: panel ? objects.map(({ touch: _touch, ...object }) => object) : objects,
    }),
    dispose,
  };
}
