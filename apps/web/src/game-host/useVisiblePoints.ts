import { useEffect, useMemo } from 'react';
import useSWR from 'swr';

import { useAppI18n } from '@/i18n/useAppI18n';

import { ADVENTURE_POINT_ID, type Game, type VisiblePoint } from './contract.ts';
import { listVisibleGames, type GameHostAdapter } from './runtime.ts';

/**
 * The points of one exploration, or undefined until the first answer. A failed read keeps the known list, and SWR
 * reads again on its own, also when the network returns. Closing an overlay reads again.
 */
export function useVisiblePoints(adapter: GameHostAdapter | null, games: boolean, covered: boolean): VisiblePoint[] | undefined {
  const { language, t } = useAppI18n();
  // The effect below makes the first read too.
  const { data, error, mutate } = useSWR(adapter && ['games', adapter] as const, ([, host]) => listVisibleGames(host), {
    revalidateOnFocus: false,
    revalidateOnMount: false,
  });
  useEffect(() => {
    if (!covered) void mutate();
  }, [adapter, covered, games, mutate]);

  const known = data ?? (error ? NO_GAMES : undefined);
  const adventure = t('gameHost.adventure');
  return useMemo(
    () => known && [
      ...known.map(({ pointId, title }): VisiblePoint => ({ pointId, kind: 'game', title: title[language] })),
      ...(adapter?.AdventureEntry ? [{ pointId: ADVENTURE_POINT_ID, kind: 'adventure' as const, title: adventure }] : []),
    ],
    [adapter, adventure, known, language],
  );
}

const NO_GAMES: Game[] = [];
