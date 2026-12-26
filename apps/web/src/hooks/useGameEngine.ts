import { useCallback, useRef } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { ApiRequestError } from '@/lib/api-error';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { createIdempotencyKey } from '@/lib/idempotency';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';
import { showRefusal } from '@/adventure-entry/refusal-notice';
import { reloadActiveSlot } from '@/adventure-entry/sync';
import { getActiveAdventure, getRemoteSaveSignal, setRemoteSaveRecord, type RemoteSaveRecordV2 } from '@/lib/remote-save-v2';
import type { ActionResult, CoreSaveData } from '@/types/engine';
import { mutateSave } from './useSave';

function applyCanonicalActionResult(result: ActionResult, expectedUid: string): ActionResult {
  const record = result.data?.record as RemoteSaveRecordV2 | undefined;
  const save = result.data?.save;
  if (getCurrentAuthUser()?.uid !== expectedUid) {
    throw new Error('Discarded a response for a previous authenticated user.');
  }
  if (record?.schema_version !== 'anify-save-v2' || record.uid !== expectedUid) {
    throw new Error('Engine action response contains an invalid save owner.');
  }
  if (!save || typeof save !== 'object') {
    throw new Error('Engine action response is missing the canonical save.');
  }
  setRemoteSaveRecord(record);
  void mutateSave(save as CoreSaveData);
  return result;
}

function isActionResult(value: unknown): value is ActionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<ActionResult>;
  return typeof candidate.success === 'boolean'
    && typeof candidate.message === 'string'
    && typeof candidate.stateChanged === 'boolean';
}

/** Engine refused a write made for a save that is no longer active. */
function isActiveSlotMismatch(error: unknown): boolean {
  if (!(error instanceof ApiRequestError) || error.status !== 409) return false;
  const code = (error.payload as { error?: unknown } | null)?.error;
  return code === 'active_slot_mismatch' || code === 'slot_changed';
}

export function useGameEngine() {
  const { user, isLoading } = useAuth();
  const { t } = useAppI18n();
  const queueTailRef = useRef<Promise<void>>(Promise.resolve());

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueTailRef.current.then(task, task);
    queueTailRef.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  const dispatch = useCallback((command: string): Promise<ActionResult> => {
    if (!user) {
      return Promise.resolve({ success: false, message: t('engine.notReady'), stateChanged: false });
    }
    const expectedUid = user.uid;
    // Pin the slot the player acted on: a queued command must not follow a later switch.
    const active = getActiveAdventure();
    const signal = getRemoteSaveSignal();
    return enqueue(async () => {
      let explained = false;
      try {
        const result = await api.request('/v1/player/action', {
          method: 'POST',
          body: JSON.stringify({ command, active }),
          signal,
          idempotencyKey: createIdempotencyKey('game-dispatch'),
          suppressGlobalError: true,
        }).catch(async (error: unknown) => {
          if (isActiveSlotMismatch(error)) {
            // Reading the real slot can replace this page, so the reason is shown outside it.
            showRefusal(expectedUid, 'outOfSync');
            await reloadActiveSlot();
            explained = true;
            throw new Error(t('adventureEntry.error.outOfSync'));
          }
          if (error instanceof ApiRequestError && error.status === 409
            && isActionResult(error.payload) && !error.payload.success) {
            return error.payload;
          }
          throw error;
        }) as ActionResult;
        return applyCanonicalActionResult(result, expectedUid);
      } catch (error) {
        if (!explained && !(error instanceof DOMException && error.name === 'AbortError')) {
          reportGlobalRequestError(error, { endpoint: '/v1/player/action' });
          // Engine may have done it before the answer was lost, and the old save would invite the player to do it again.
          void mutateSave(undefined, true);
        }
        throw error;
      }
    });
  }, [enqueue, t, user]);

  return {
    dispatch,
    ready: !isLoading && !!user,
  };
}
