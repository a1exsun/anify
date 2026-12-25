// src/hooks/useDispatch.ts — Simplified dispatch hook with ready-state guard
import { useCallback } from 'react';
import { useEngine } from '@/contexts/GameEngineContext';
import type { ActionResult } from '@/types/engine';
import i18n from '@/i18n';

export function useDispatch() {
  const { dispatch: engineDispatch, ready } = useEngine();

  const dispatch = useCallback(async (command: string): Promise<ActionResult> => {
    if (!ready) {
      return { success: false, message: i18n.t('engine.notReady'), stateChanged: false };
    }
    return engineDispatch(command);
  }, [engineDispatch, ready]);

  return { dispatch, ready };
}
