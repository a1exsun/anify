// src/hooks/useDispatch.ts — Simplified dispatch hook with ready-state guard
import { useCallback, useState } from 'react';
import { dismissRefusal, showEngineRefusal } from '@/adventure-entry/refusal-notice';
import { useAuth } from '@/contexts/AuthContext';
import { useEngine } from '@/contexts/GameEngineContext';
import { useSave } from '@/hooks/useSave';
import type { ActionResult } from '@/types/engine';
import i18n from '@/i18n';

export function useDispatch() {
  const { dispatch: engineDispatch, ready } = useEngine();
  const uid = useAuth().user?.uid;
  const { save } = useSave();
  const [running, setRunning] = useState(false);

  const dispatch = useCallback(async (command: string): Promise<ActionResult> => {
    if (!ready) {
      return { success: false, message: i18n.t('engine.notReady'), stateChanged: false };
    }
    return engineDispatch(command);
  }, [engineDispatch, ready]);

  /** For pages without a place of their own to say why Engine refused a command. */
  const dispatchExplained = useCallback(async (command: string): Promise<ActionResult> => {
    dismissRefusal();
    setRunning(true);
    try {
      const result = await dispatch(command);
      const { refusal } = result;
      if (refusal && uid) {
        // The save the player acted on still names an item that the new one may no longer hold.
        const item = 'itemId' in refusal ? save?.inventory.find((entry) => entry.itemId === refusal.itemId)?.name : '';
        showEngineRefusal(uid, refusal, item ?? i18n.t('me.inventory.unknownItem'));
      }
      return result;
    } finally {
      setRunning(false);
    }
  }, [dispatch, save, uid]);

  // A second press before the answer would drop one more item, or be refused for what the first one did.
  return { dispatch, dispatchExplained, ready: ready && !running };
}
