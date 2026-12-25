import { useEffect, useMemo } from 'react';
import useSWR from 'swr';

import { useAppI18n } from '@/i18n/useAppI18n';

import { ADVENTURE_POINT, type VisiblePoint } from './contract.ts';
import { listVisibleGames, type GameHostAdapter } from './runtime.ts';

/**
 * The points of one exploration, or undefined until the first answer. A failed read keeps the known list, and SWR
 * reads again on its own, also when the network returns. Closing an overlay reads again, so a revoked point disappears.
 */
export function useVisiblePoints(adapter: GameHostAdapter | null, games: boolean, covered: boolean): VisiblePoint[] | undefined {
  const { t } = useAppI18n();
  // The effect below makes the first read too.
  const { data, error, mutate } = useSWR(adapter && ['game-points', adapter] as const, ([, host]) => listVisibleGames(host), {
    revalidateOnFocus: false,
    revalidateOnMount: false,
  });
  useEffect(() => {
    if (!covered) void mutate();
  }, [adapter, covered, games, mutate]);

  const known = data ?? (error ? NO_GAMES : undefined);
  const title = t('gameHost.adventure');
  return useMemo(
    () => known && (adapter?.AdventureEntry ? [...known, { ...ADVENTURE_POINT, title }] : known),
    [adapter, known, title],
  );
}

const NO_GAMES: VisiblePoint[] = [];
