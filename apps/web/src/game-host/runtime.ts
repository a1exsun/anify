import type { ComponentType } from 'react';
import { createStore } from 'zustand/vanilla';

import { ADVENTURE_POINT, GameHostError, parseEntryUrl, parseGamePoints, type VisiblePoint } from './contract.ts';
import type { Show, Stage } from './stage.ts';

/** One adapter instance stands for one exploration: one identity in one scene, valid only while it is installed. */
export interface GameHostAdapter {
  uid: string;
  /** Live check that the identity this adapter was created for is still signed in. */
  isAuthorized: () => boolean;
  /** Raw GET /api/game-points response. */
  listGames: (signal?: AbortSignal) => Promise<unknown>;
  /** Raw POST /api/game-points/launch response. */
  launchGame: (pointId: string, signal: AbortSignal) => Promise<unknown>;
  gameOrigins: readonly string[];
  /** Stops the page's own scene input while an overlay is open; the returned function restores it. */
  suspendInput: () => () => void;
  /** The adventure point stays hidden until its module is injected. */
  AdventureEntry?: ComponentType<{ onClose: () => void }>;
}

/** What the keys of the scene do with the buttons that the page draws. `away` means that they are back on the pieces. */
export type TableKey = 'previous' | 'next' | 'press' | 'away';

/** A game at the table of the scene. The scene shows it and hands back what the player does there. */
export interface HostTable extends Stage {
  pointId: string;
  /** The scene has built the table. Until then the game is paused. */
  ready: boolean;
  show?: Show;
  onReady: (ok: boolean) => void;
  onPick: (id: string) => void;
  onButton: (key: TableKey) => void;
  onLeave: () => void;
}

interface HostActivity {
  id: number;
  /** Absent while the requested ID is still being checked. */
  point?: VisiblePoint;
  AdventureEntry?: GameHostAdapter['AdventureEntry'];
  /** The player still has to accept the third-party notice; nothing is launched before that. */
  awaitingConsent?: boolean;
  entryUrl?: string;
  started: boolean;
  table?: HostTable;
}

interface HostState {
  activity: HostActivity | null;
  failure: 'launch' | 'interrupted' | null;
}

export const hostStore = createStore<HostState>(() => ({ activity: null, failure: null }));

let adapter: GameHostAdapter | null = null;
let lastActivityId = 0;
// In memory only. Every uploaded version has its own point ID, so a new version asks again.
const acknowledgedGames = new Set<string>();
let pending: { controller: AbortController; resolve: () => void; reject: (error: GameHostError) => void; consent?: () => void } | null = null;

export function installGameHostAdapter(next: GameHostAdapter): () => void {
  closeActivity();
  hostStore.setState({ failure: null });
  adapter = next;
  return () => {
    if (adapter !== next) return;
    adapter = null;
    closeActivity();
  };
}

/** Lets a scene drop messages that belong to an exploration that has already ended. */
export function isCurrentAdapter(candidate: GameHostAdapter): boolean {
  return adapter === candidate && candidate.isAuthorized();
}

/** Empty once access is gone. Any other failure is thrown, because it says nothing about the games. */
export async function listVisibleGames(host: GameHostAdapter): Promise<VisiblePoint[]> {
  if (!isCurrentAdapter(host)) return [];
  const games = await host.listGames().then(parseGamePoints).catch((error: unknown) => {
    if (isAccessLost(error)) return [];
    console.warn('[game-host] The game directory is unavailable:', error);
    throw error;
  });
  return isCurrentAdapter(host) ? games : [];
}

/** Resolves once the adventure is open or the game has started; rejects when access is denied, fails or is cancelled. */
export function dispatchPoint(pointId: string): Promise<void> {
  const host = adapter;
  if (!host) return Promise.reject(new GameHostError('unauthorized'));
  if (isGameHostActive()) return Promise.reject(new GameHostError('busy'));

  return new Promise((resolve, reject) => {
    const id = ++lastActivityId;
    const controller = new AbortController();
    pending = { controller, resolve, reject };
    hostStore.setState({ activity: { id, started: false }, failure: null });
    open(host, pointId, id, controller.signal).catch((error: unknown) => {
      closeActivity(id, error instanceof GameHostError ? error : new GameHostError('request-failed', { cause: error }));
    });
  });
}

async function open(host: GameHostAdapter, pointId: string, id: number, signal: AbortSignal): Promise<void> {
  const assertCurrent = () => {
    if (signal.aborted) throw new GameHostError('cancelled');
    if (!isCurrentAdapter(host)) throw new GameHostError('unauthorized');
  };
  assertCurrent();

  if (pointId === ADVENTURE_POINT.pointId && host.AdventureEntry) {
    updateActivity(id, { point: ADVENTURE_POINT, AdventureEntry: host.AdventureEntry });
    markStarted(id);
    return;
  }

  const point = parseGamePoints(await host.listGames(signal)).find((candidate) => candidate.pointId === pointId);
  assertCurrent();
  if (!point) throw new GameHostError('unknown-point');
  updateActivity(id, { point });

  const acknowledgement = `${host.uid} ${pointId}`;
  if (!acknowledgedGames.has(acknowledgement)) {
    await new Promise<void>((resolve) => {
      if (pending) pending.consent = resolve;
      signal.addEventListener('abort', () => resolve(), { once: true });
      updateActivity(id, { awaitingConsent: true });
    });
    assertCurrent();
    acknowledgedGames.add(acknowledgement);
    updateActivity(id, { awaitingConsent: false });
  }

  // Launching authorizes again on the server, so access lost while the notice was open is caught here.
  const launch = await host.launchGame(pointId, signal);
  assertCurrent();
  updateActivity(id, { entryUrl: parseEntryUrl(launch, host.gameOrigins, pointId) });
}

function updateActivity(id: number, patch: Partial<HostActivity>): void {
  hostStore.setState(({ activity }) => (activity?.id === id ? { activity: { ...activity, ...patch } } : {}));
}

export function acceptNotice(id: number): void {
  if (hostStore.getState().activity?.id === id) pending?.consent?.();
}

export function updateTable(id: number, patch: Partial<HostTable>): void {
  const { activity } = hostStore.getState();
  if (activity?.id === id) updateActivity(id, { table: { ...activity.table, ...patch } as HostTable });
}

export function markStarted(id: number): void {
  if (hostStore.getState().activity?.id !== id) return;
  updateActivity(id, { started: true });
  pending?.resolve();
}

/** Engine answers 409 both when the player left reality and for a passing save change; only the first ends access. */
function isAccessLost(error: unknown): boolean {
  const { status, payload } = (error ?? {}) as { status?: number; payload?: { error?: unknown } | null };
  return status === 401 || status === 403 || status === 404 || (status === 409 && payload?.error === 'not_exploring');
}

/** Closes a resumed game whose access is gone. An unreachable directory alone does not cost the player their progress. */
export async function reverifyGame(id: number): Promise<void> {
  const host = adapter;
  const { activity } = hostStore.getState();
  if (!host || !pending || activity?.id !== id || !activity.started || activity.point?.kind !== 'game') return;
  const { pointId } = activity.point;
  const revoked = await host.listGames(pending.controller.signal).then(
    (response) => !parseGamePoints(response).some((point) => point.pointId === pointId),
    isAccessLost,
  ).catch(() => false);
  if (revoked || !isCurrentAdapter(host)) closeActivity(id, new GameHostError('unauthorized'));
}

/** Ends the given activity, or whichever is current; late calls for an earlier activity are ignored. */
export function closeActivity(id?: number, error?: GameHostError): void {
  const { activity } = hostStore.getState();
  if (!activity || (id !== undefined && activity.id !== id)) return;
  const ending = pending;
  pending = null;
  hostStore.setState({
    activity: null,
    failure: !error ? null : activity.started ? 'interrupted' : 'launch',
  });
  ending?.controller.abort();
  ending?.reject(error ?? new GameHostError('cancelled'));
}

function isGameHostActive(): boolean {
  return hostStore.getState().activity !== null;
}
