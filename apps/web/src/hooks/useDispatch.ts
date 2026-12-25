// src/hooks/useDispatch.ts — Simplified dispatch hook with ready-state guard
import { useCallback } from 'react';
import { dismissRefusal, showRefusalMessage } from '@/adventure-entry/refusal-notice';
import { useAuth } from '@/contexts/AuthContext';
import { useEngine } from '@/contexts/GameEngineContext';
import type { ActionResult } from '@/types/engine';
import i18n from '@/i18n';

export function useDispatch() {
  const { dispatch: engineDispatch, ready } = useEngine();
  const uid = useAuth().user?.uid;

  const dispatch = useCallback(async (command: string): Promise<ActionResult> => {
    if (!ready) {
      return { success: false, message: i18n.t('engine.notReady'), stateChanged: false };
    }
    return engineDispatch(command);
  }, [engineDispatch, ready]);

  /** For pages without a place of their own to say why Engine refused a command. */
  const dispatchExplained = useCallback(async (command: string): Promise<ActionResult> => {
    dismissRefusal();
    const result = await dispatch(command);
    if (!result.success && uid) showRefusalMessage(uid, result.message);
    return result;
  }, [dispatch, uid]);

  return { dispatch, dispatchExplained, ready };
}
