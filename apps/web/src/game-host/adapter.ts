import { api } from '@/lib/api';
import { getCurrentAuthUser } from '@/lib/auth/current-user';

import { parseGameOrigins } from './contract.ts';
import type { GameHostAdapter } from './runtime.ts';

interface CreateGameHostAdapterOptions {
  uid: string;
  canPlay?: () => boolean;
  suspendInput: GameHostAdapter['suspendInput'];
  AdventureEntry?: GameHostAdapter['AdventureEntry'];
}

const gameOrigins = parseGameOrigins(import.meta.env.VITE_GAME_ORIGINS, window.location.origin);
const requestOptions = { cache: 'no-store', redirect: 'error', suppressGlobalError: true } as const;

/** Create a new adapter for every exploration, identity or scene change; GameHost revokes the previous one. */
export function createGameHostAdapter({ uid, suspendInput, AdventureEntry, canPlay = () => true }: CreateGameHostAdapterOptions): GameHostAdapter {
  return {
    uid,
    suspendInput,
    AdventureEntry,
    gameOrigins,
    isAuthorized: () => getCurrentAuthUser()?.uid === uid,
    // Without an isolated game origin nothing could be opened, so the directory is not requested.
    listGames: async (signal) => canPlay() && gameOrigins.length
      ? api.request('/game-points', { ...requestOptions, signal })
      : { points: [] },
    launchGame: (pointId, signal) => !canPlay() ? Promise.reject(new Error('Game unavailable')) : api.request('/game-points/launch', {
      ...requestOptions,
      method: 'POST',
      body: JSON.stringify({ pointId }),
      signal,
    }),
  };
}
