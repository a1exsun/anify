import type { Room } from '@anify/module-contract/room';

import type { TableKey } from '../game-host/runtime.ts';
import type { Show, Stage } from '../game-host/stage.ts';
import type { AppLanguage } from '../i18n/types.ts';
import type { SceneSettings } from './sceneSettings.ts';

/**
 * Contract between the explore page and one embedded UE page. UE receives display points only: no identity, token or save.
 * The page draws every control over the picture, and UE draws none.
 *
 * 1. The UE page posts `ready` to `window.parent` exactly once, transferring one MessagePort. `targetOrigin` is the Web
 *    origin from the page's own allowlist, never `*`.
 * 2. Every later message uses that port. Messages hold exactly the listed keys; anything else is ignored.
 * 3. Removing the iframe ends the session. There is no shutdown message.
 */
export const SCENE_BRIDGE_VERSION = 1;
/** The only point of kind `create`. No room may have this ID. */
export const CREATE_POINT = 'room:new';
/** UE ignores a longer list as a whole. The same number is in scene-bridge.js and SceneBridge.cpp of apps/ue. */
export const MAX_SCENE_POINTS = 512;

export interface ScenePoint {
  pointId: string;
  /** The door lists each `room`, which opens inside the scene. `create` has a place of its own and leaves the apartment for the page where the
   * player makes a scene. The others open a panel of Web, which pauses the scene. */
  kind: 'adventure' | 'game' | 'room' | 'create';
  title: string;
}

/** Host to UE. `start` is always first and `points` replaces the whole list. Only `resume` may end a `pause`. */
export type HostToScene =
  /** `anchorId` is a place this scene reported earlier. UE checks it against its own table and falls back to its spawn. */
  | { type: 'anify.scene.start'; v: 1; points: ScenePoint[]; anchorId: string | null }
  | { type: 'anify.scene.points'; v: 1; points: ScenePoint[] }
  /** The scene is silent until it hears `true`. A pause silences it too. */
  | { type: 'anify.scene.sound'; v: 1; on: boolean }
  /** Release held keys, touches and the pointer lock, stop game input and mute sound. */
  | { type: 'anify.scene.pause'; v: 1 }
  | { type: 'anify.scene.resume'; v: 1 }
  /** CSS pixels at the top of the frame that the status bar covers, 0 without one. Sent after `start` and when it changes. */
  | { type: 'anify.scene.insets'; v: 1; top: number }
  /** The language of the scene's own texts. Sent after `start` and when the player changes it. */
  | { type: 'anify.scene.language'; v: 1; language: AppLanguage }
  /** Sent after `start` and on every change, also during a pause. The page keeps them. */
  | { type: 'anify.scene.settings'; v: 1; settings: SceneSettings }
  /** The stick of the page: right and forward, at most 1 long. It holds until the next one. Like `look` and `press` it does nothing in a pause, at a table and at the computer. */
  | { type: 'anify.scene.move'; v: 1; x: number; y: number }
  /** The camera goes this many degrees right and up, before the settings of the player. */
  | { type: 'anify.scene.look'; v: 1; x: number; y: number }
  /** `jump` and `sprint` hold until `down` is false. The others act on `true`. */
  | { type: 'anify.scene.press'; v: 1; key: SceneAction; down: boolean }
  /** Back to where the apartment or the room begins. */
  | { type: 'anify.scene.reset'; v: 1 }
  /** Out of a room. */
  | { type: 'anify.scene.exit'; v: 1 }
  /** Get up from the computer. */
  | { type: 'anify.scene.stand'; v: 1 }
  /** Use the door for the player, who came for this room. The scene answers with `activate`, as if they had chosen it there. It ignores a room
   * that is not in the list, and any while another is on its way, inside a room and at a table. */
  | { type: 'anify.scene.open'; v: 1; pointId: string }
  | SceneRoom
  /** Build the table of a game and seat the player there. `pointId` is the game. */
  | ({ type: 'anify.scene.stage'; v: 1; pointId: string } & Stage)
  | ({ type: 'anify.scene.show'; v: 1 } & Pick<Show, 'ms' | 'objects' | 'seats'>)
  /** The game is over. Bring the player back to where they were. */
  | { type: 'anify.scene.leave'; v: 1 };

/** The answer to `activate` with a room. `model` is its glb, or null when the download failed. The scene trusts none of its bytes. */
export interface SceneRoom {
  type: 'anify.scene.room';
  v: 1;
  pointId: string;
  spawn: Room['spawn'];
  noCollision: string[];
  model: ArrayBuffer | null;
}

export type SceneAction = 'interact' | 'jump' | 'sprint' | 'crouch' | 'gait';
/** What the player holds, which decides the controls and the hints of the page. */
export type SceneDevice = 'keys' | 'gamepad' | 'touch';
/** `back` closes what covers the scene. */
export type SceneKey = TableKey | 'back';

/** What the player can use now. The place is a part of the frame, from its top left corner. */
export interface ScenePrompt {
  type: 'anify.scene.prompt';
  v: 1;
  text: string | null;
  x: number;
  y: number;
}

export type SceneFailure = 'unsupported' | 'load' | 'gpu-lost' | 'crashed';

export interface SceneProgress {
  type: 'anify.scene.progress';
  v: 1;
  cover: 'loading' | 'engine' | 'level' | 'ready' | 'click' | 'lifted';
  tier: 'unknown' | 'desktop' | 'deferred' | 'mobile' | 'forward';
  frame: boolean;
  bound: boolean;
}

/** UE to host. */
export type SceneToHost =
  | SceneProgress
  | ScenePrompt
  /** The first real frame is on screen and input works. */
  | { type: 'anify.scene.playable'; v: 1 }
  /** The player used a point from the current list. */
  | { type: 'anify.scene.activate'; v: 1; pointId: string }
  /** The last named safe standing place the player reached, or `room:<id>` inside a room. A start with a room begins at the door that leads there. */
  | { type: 'anify.scene.anchor'; v: 1; anchorId: string }
  /** The answer to `stage`. After false the scene is as it was before. */
  | { type: 'anify.scene.staged'; v: 1; ok: boolean }
  /** The player chose an object that has `touch`. */
  | { type: 'anify.scene.pick'; v: 1; id: string }
  /** A key or the gamepad for the buttons that the host draws. The focus stays in the scene. In a pause only the gamepad sends it. */
  | { type: 'anify.scene.button'; v: 1; key: SceneKey }
  /** Sent once when the scene is playable, and when it changes. */
  | { type: 'anify.scene.device'; v: 1; device: SceneDevice }
  /** The player asks for the settings. */
  | { type: 'anify.scene.menu'; v: 1 }
  /** The player used a cabinet or a door with more than one choice. */
  | { type: 'anify.scene.list'; v: 1; kind: 'game' | 'room' }
  /** The player sits at the computer and its display fills the frame, until `stand`. */
  | { type: 'anify.scene.seated'; v: 1 }
  /** The player wants to leave the table. The host asks first, and then sends its own `leave`. */
  | { type: 'anify.scene.leave'; v: 1 }
  /** Terminal. UE must report this instead of reloading itself. */
  | { type: 'anify.scene.failed'; v: 1; code: SceneFailure };

const FAILURES: readonly string[] = ['unsupported', 'load', 'gpu-lost', 'crashed'] satisfies SceneFailure[];
const KEYS: readonly string[] = ['previous', 'next', 'press', 'away', 'back'] satisfies SceneKey[];
const DEVICES: readonly string[] = ['keys', 'gamepad', 'touch'] satisfies SceneDevice[];
const ANCHOR_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/;

function hasShape(value: unknown, type: string, key?: string, kind = 'string'): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.type === type && record.v === SCENE_BRIDGE_VERSION
    && Object.keys(record).length === (key ? 3 : 2) && (!key || typeof record[key] === kind);
}

export function isSceneReady(value: unknown): boolean {
  return hasShape(value, 'anify.scene.ready');
}

export function parseSceneMessage(value: unknown): SceneToHost | null {
  if (value && typeof value === 'object') {
    const p = value as Partial<SceneProgress>;
    if (p.type === 'anify.scene.progress' && p.v === 1 && Object.keys(p).length === 6
      && typeof p.bound === 'boolean' && typeof p.frame === 'boolean'
      && ['loading', 'engine', 'level', 'ready', 'click', 'lifted'].includes(p.cover ?? '')
      && ['unknown', 'desktop', 'deferred', 'mobile', 'forward'].includes(p.tier ?? '')) return p as SceneProgress;
    const prompt = value as Partial<ScenePrompt>;
    if (prompt.type === 'anify.scene.prompt' && prompt.v === 1 && Object.keys(prompt).length === 5
      && (prompt.text === null || typeof prompt.text === 'string') && Number.isFinite(prompt.x) && Number.isFinite(prompt.y)) return prompt as ScenePrompt;
  }
  if (hasShape(value, 'anify.scene.playable') || hasShape(value, 'anify.scene.leave')
    || hasShape(value, 'anify.scene.activate', 'pointId') || hasShape(value, 'anify.scene.pick', 'id')
    || hasShape(value, 'anify.scene.staged', 'ok', 'boolean') || hasShape(value, 'anify.scene.menu') || hasShape(value, 'anify.scene.seated')) return value as SceneToHost;
  if (hasShape(value, 'anify.scene.anchor', 'anchorId') && ANCHOR_ID.test(value.anchorId as string)) return value as SceneToHost;
  if (hasShape(value, 'anify.scene.device', 'device') && DEVICES.includes(value.device as string)) return value as SceneToHost;
  if (hasShape(value, 'anify.scene.list', 'kind') && ['game', 'room'].includes(value.kind as string)) return value as SceneToHost;
  if (hasShape(value, 'anify.scene.button', 'key') && KEYS.includes(value.key as string)) return value as SceneToHost;
  if (hasShape(value, 'anify.scene.failed', 'code') && FAILURES.includes(value.code as string)) return value as SceneToHost;
  return null;
}
