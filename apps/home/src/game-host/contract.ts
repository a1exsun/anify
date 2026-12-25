export interface VisiblePoint {
  pointId: string;
  kind: 'game' | 'adventure';
  title: string;
}

export const ADVENTURE_POINT: VisiblePoint = { pointId: 'adventure:worlds', kind: 'adventure', title: '绘画冒险' };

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
// Player ticket: /player/<uploadId>.<launchId>.<epoch>.<expiry>.<signature>/<package sha256>/index.html
const ENTRY_PATH = /^\/player\/([0-9a-f]{32})\.[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[1-9][0-9]{0,14}\.[0-9]{10}\.[A-Za-z0-9_-]{43}\/[0-9a-f]{64}\/index\.html$/;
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

export function parseGamePoints(value: unknown): VisiblePoint[] {
  if (!isRecord(value) || !Array.isArray(value.points)) throw new GameHostError('invalid-response');
  const seen = new Set<string>();
  return value.points.map((point: unknown): VisiblePoint => {
    if (
      !isRecord(point)
      || point.kind !== 'game'
      || typeof point.pointId !== 'string'
      || !GAME_POINT_ID.test(point.pointId)
      || seen.has(point.pointId)
      || typeof point.title !== 'string'
      || !point.title.trim()
    ) throw new GameHostError('invalid-response');
    seen.add(point.pointId);
    return { pointId: point.pointId, kind: 'game', title: point.title };
  });
}

/** Keeps only canonical origins that are isolated from the host; plain HTTP is accepted for loopback alone. */
export function parseGameOrigins(value: string | undefined, hostOrigin: string): string[] {
  return (value ?? '').split(',').map((entry) => entry.trim()).filter((entry) => {
    const url = ORIGIN.test(entry) ? parseUrl(entry) : null;
    if (!url || url.origin !== entry || entry === hostOrigin) return false;
    return url.protocol === 'https:' || LOOPBACK_HOSTS.includes(url.hostname);
  });
}

/**
 * Expiry is left to the game origin, because a wrong player clock would reject valid tickets.
 * Accepts only a canonical player ticket on an allowed origin that was issued for this very point.
 */
export function parseEntryUrl(value: unknown, gameOrigins: readonly string[], pointId: string): string {
  const entryUrl = isRecord(value) ? value.entryUrl : undefined;
  if (typeof entryUrl === 'string') {
    const url = parseUrl(entryUrl);
    const ticket = url && ENTRY_PATH.exec(url.pathname);
    if (
      ticket
      && gameOrigins.includes(url.origin)
      && entryUrl === `${url.origin}${url.pathname}`
      && pointId === `game:${ticket[1]}`
    ) return entryUrl;
  }
  throw new GameHostError('invalid-response');
}
