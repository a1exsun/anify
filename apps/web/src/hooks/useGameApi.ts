import { useEffect, useState } from 'react';

import { api } from '@/lib/api';

interface AsyncState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
}

interface UseFetchOnceOptions {
  enabled?: boolean;
}

function useFetchOnce<T>(
  endpoint: string,
  options: UseFetchOnceOptions = {},
): AsyncState<T> {
  const enabled = options.enabled ?? true;
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    isLoading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    if (!enabled) {
      setState({ data: null, isLoading: false, error: null });
      return () => {
        cancelled = true;
      };
    }

    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    api
      .request(endpoint)
      .then((raw) => {
        if (cancelled) return;
        setState({ data: raw as T, isLoading: false, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({ data: null, isLoading: false, error: String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint, enabled]);

  return state;
}

// ============================================================================
// Battle
// ============================================================================

export interface Combatant {
  id: string;
  name: string;
  avatar: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  isEnemy: boolean;
  status?: string[];
}

export interface Skill {
  id: string;
  name: string;
  icon: string;
  type: 'attack' | 'magic' | 'heal' | 'buff' | 'debuff';
  mpCost: number;
  damage?: number;
  description: string;
  target: 'single' | 'all' | 'self' | 'ally';
}

interface BattleData {
  party: Combatant[];
  enemies: Combatant[];
  skills: Skill[];
}

export function useBattleDataApi() {
  return useFetchOnce<BattleData>('/v1/battles/demo');
}

// ============================================================================
// Home
// ============================================================================

export interface HomeScene {
  id: string;
  name: string;
  description: string;
  thumbnail: string;
  splatUrl: string;
  type: 'indoor' | 'outdoor' | 'fantasy';
  isUnlocked: boolean;
}

export function useHomeScenesApi(worldId = 'anthromyth') {
  const endpoint = `/v1/home/scenes?worldId=${encodeURIComponent(worldId)}`;
  return useFetchOnce<{ worldId: string; scenes: HomeScene[] }>(endpoint);
}
