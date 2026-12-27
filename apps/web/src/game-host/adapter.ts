import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { fetchFromServer } from '@/lib/fetchFromServer';

import { parseGameOrigins, parseGames } from './contract.ts';
import type { GameHostAdapter } from './runtime.ts';

interface CreateGameHostAdapterOptions {
  uid: string;
  canPlay?: () => boolean;
  suspendInput: GameHostAdapter['suspendInput'];
  AdventureEntry?: GameHostAdapter['AdventureEntry'];
}

const [gameOrigin] = parseGameOrigins(import.meta.env.VITE_GAME_ORIGIN, window.location.origin);

/** Create a new adapter for every exploration, identity or scene change; GameHost revokes the previous one. */
export function createGameHostAdapter({ uid, suspendInput, AdventureEntry, canPlay = () => true }: CreateGameHostAdapterOptions): GameHostAdapter {
  return {
    uid,
    suspendInput,
    AdventureEntry,
    isAuthorized: () => getCurrentAuthUser()?.uid === uid,
    listGames: async (signal) => {
      // Without an isolated game origin nothing could be opened, so the list is not requested.
      if (!gameOrigin || !canPlay()) return [];
      const response = await fetchFromServer(`${gameOrigin}/games.json`, { cache: 'no-cache', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal });
      if (!response.ok) throw new Error(`The list of games answered ${response.status}.`);
      return parseGames(await response.json(), gameOrigin);
    },
  };
}
