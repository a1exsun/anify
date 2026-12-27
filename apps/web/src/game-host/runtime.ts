import type { ComponentType } from 'react';
import { createStore } from 'zustand/vanilla';

import { ADVENTURE_POINT_ID, GameHostError, type Game } from './contract.ts';
import type { Show, Stage } from './stage.ts';

/** One adapter instance stands for one exploration: one identity in one scene, valid only while it is installed. */
export interface GameHostAdapter {
  uid: string;
  /** Live check that the identity this adapter was created for is still signed in. */
  isAuthorized: () => boolean;
  /** The games that this player may open now. */
  listGames: (signal?: AbortSignal) => Promise<Game[]>;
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
  /** Both are absent while the requested ID is still being checked. */
  game?: Game;
  AdventureEntry?: GameHostAdapter['AdventureEntry'];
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
let pending: { controller: AbortController; resolve: () => void; reject: (error: GameHostError) => void } | null = null;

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

/** Empty once access is gone. A failure is thrown, because it says nothing about the games. */
export async function listVisibleGames(host: GameHostAdapter): Promise<Game[]> {
  if (!isCurrentAdapter(host)) return [];
  const games = await host.listGames().catch((error: unknown) => {
    console.warn('[game-host] The list of games is unavailable:', error);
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

  if (pointId === ADVENTURE_POINT_ID && host.AdventureEntry) {
    updateActivity(id, { AdventureEntry: host.AdventureEntry });
    markStarted(id);
    return;
  }

  // Read again, because an address changes with every version of a game.
  const game = (await host.listGames(signal)).find((candidate) => candidate.pointId === pointId);
  assertCurrent();
  if (!game) throw new GameHostError('unknown-point');
  updateActivity(id, { game });
}

function updateActivity(id: number, patch: Partial<HostActivity>): void {
  hostStore.setState(({ activity }) => (activity?.id === id ? { activity: { ...activity, ...patch } } : {}));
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
