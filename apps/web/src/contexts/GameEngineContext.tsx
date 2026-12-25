// src/contexts/GameEngineContext.tsx — React Context for GameEngine
import { createContext, useContext, type ReactNode } from 'react';
import { useGameEngine } from '@/hooks/useGameEngine';
import type { ActionResult } from '@/types/engine';

interface GameEngineContextValue {
  dispatch: (command: string) => Promise<ActionResult>;
  ready: boolean;
}

const GameEngineContext = createContext<GameEngineContextValue | null>(null);

export function GameEngineProvider({ children }: { children: ReactNode }) {
  const value = useGameEngine();
  return (
    <GameEngineContext.Provider value={value}>
      {children}
    </GameEngineContext.Provider>
  );
}

export function useEngine(): GameEngineContextValue {
  const ctx = useContext(GameEngineContext);
  if (!ctx) throw new Error('useEngine must be used within GameEngineProvider');
  return ctx;
}
