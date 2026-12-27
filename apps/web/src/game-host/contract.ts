import type { AppLanguage } from '../i18n/types.ts';

export interface VisiblePoint {
  pointId: string;
  kind: 'game' | 'adventure';
  title: string;
}

/** One game of `apps/web/games`. */
export interface Game {
  pointId: string;
  title: Record<AppLanguage, string>;
  entryUrl: string;
}

export const ADVENTURE_POINT_ID = 'adventure:worlds';

export const READY_MESSAGE = 'anify.game.ready';
export const START_MESSAGE = 'anify.game.start';
export const EXIT_MESSAGE = 'anify.game.exit';
export const PAUSE_MESSAGE = 'anify.game.pause';
export const RESUME_MESSAGE = 'anify.game.resume';

export type GameHostErrorCode =
  | 'busy'
  | 'cancelled'
  | 'disconnected'
  | 'invalid-response'
  | 'navigation'
  | 'protocol'
  | 'request-failed'
  | 'timeout'
  | 'unauthorized'
  | 'unknown-point';

export class GameHostError extends Error {
  readonly code: GameHostErrorCode;

  constructor(code: GameHostErrorCode, options?: ErrorOptions) {
    super(`Game host: ${code}`, options);
    this.name = 'GameHostError';
    this.code = code;
  }
}

const GAME_POINT_ID = /^game:[0-9a-f]{32}$/;
/** The folder of the game, and the hash of its files. */
const ENTRY = /^\/[a-z][a-z0-9-]*\/[0-9a-f]{64}\/index\.html$/;
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost'];
const ORIGIN = /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/;

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isProtocolMessage(value: unknown, type: string): boolean {
  return isRecord(value) && Object.keys(value).length === 2 && value.type === type && value.v === 1;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** Reads `games.json` of the game origin. Every page of a game is a path on that same origin. */
export function parseGames(value: unknown, origin: string): Game[] {
  if (!isRecord(value) || !Array.isArray(value.games)) throw new GameHostError('invalid-response');
  const seen = new Set<string>();
  return value.games.map((game: unknown): Game => {
    if (
      !isRecord(game)
      || typeof game.pointId !== 'string'
      || !GAME_POINT_ID.test(game.pointId)
      || seen.has(game.pointId)
      || !isRecord(game.title)
      || !isText(game.title.zh)
      || !isText(game.title.en)
      || typeof game.entry !== 'string'
      || !ENTRY.test(game.entry)
    ) throw new GameHostError('invalid-response');
    seen.add(game.pointId);
    return { pointId: game.pointId, title: { zh: game.title.zh, en: game.title.en }, entryUrl: origin + game.entry };
  });
}

/** The one origin that serves the games, or null without one. It has to be isolated from the host; plain HTTP is accepted for loopback alone. */
export function parseGameOrigin(value: string | undefined, hostOrigin: string): string | null {
  if (!value) return null;
  const url = ORIGIN.test(value) ? parseUrl(value) : null;
  if (url?.origin !== value || !(url.protocol === 'https:' || LOOPBACK_HOSTS.includes(url.hostname))) {
    throw new Error('VITE_GAME_ORIGIN has to be a single origin, such as https://games.example.');
  }
  return value === hostOrigin ? null : value;
}
