// src/hooks/useSave.ts — SWR-based save data hook replacing useSaveStore
import { useSyncExternalStore } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import type { CoreSaveData } from '@/types/engine';
import type { SavePlayerStats } from '@/types/save';
import { api } from '@/lib/api';
import { getCurrentAuthUser, subscribeAuthState, type CurrentAuthUser } from '@/lib/auth/current-user';
import { normalizeEngineSave } from '@/lib/save-cache';
import {
  parseRemoteSaveEnvelope,
  setRemoteSaveRecord,
  useRemoteSaveRecord,
  type RemoteSaveEnvelopeV2,
} from '@/lib/remote-save-v2';

export const SAVE_KEY = '/api/v1/player/save' as const;

export function getSaveCacheKey(uid: string): string {
  return `${SAVE_KEY}#${encodeURIComponent(uid)}`;
}

export const DEFAULT_PLAYER: SavePlayerStats = {
  level: 1, exp: 0,
  hp: 100, maxHp: 100,
  mp: 50, maxMp: 50,
  sp: 100, maxSp: 100,
  gold: 0, gem: 0,
};

type AuthSnapshot = {
  ready: boolean;
  user: CurrentAuthUser | null;
};

let authSnapshot: AuthSnapshot = {
  ready: false,
  user: getCurrentAuthUser(),
};

const authListeners = new Set<() => void>();
let authUnsubscribe: (() => void) | null = null;

function notifyAuthListeners() {
  authListeners.forEach((listener) => listener());
}

function ensureAuthSubscription() {
  if (authUnsubscribe) {
    return;
  }

  authUnsubscribe = subscribeAuthState((user) => {
    const previousUid = authSnapshot.user?.uid ?? null;
    const nextUid = user?.uid ?? null;
    authSnapshot = { ready: true, user };

    if (previousUid !== nextUid) {
      setRemoteSaveRecord(null);
      if (previousUid) {
        void globalMutate(getSaveCacheKey(previousUid), null, { revalidate: false });
      }
    }

    notifyAuthListeners();
  });
}

function subscribeToAuthSnapshot(listener: () => void) {
  authListeners.add(listener);
  ensureAuthSubscription();

  return () => {
    authListeners.delete(listener);
  };
}

function getAuthSnapshot() {
  ensureAuthSubscription();
  return authSnapshot;
}

async function fetchSave(expectedUid: string): Promise<CoreSaveData | null> {
  const user = getCurrentAuthUser();
  if (!user || user.uid !== expectedUid) return null;

  const envelope = parseRemoteSaveEnvelope(
    await api.request('/v1/player/save', { method: 'GET', suppressGlobalError: true }) as RemoteSaveEnvelopeV2,
  );
  if (getCurrentAuthUser()?.uid !== expectedUid) return null;
  if (envelope.record && envelope.record.uid !== expectedUid) {
    throw new Error('Engine save owner does not match the authenticated Firebase user.');
  }
  setRemoteSaveRecord(envelope.record, envelope);
  return envelope.record ? normalizeEngineSave(envelope.record.game) : null;
}

/**
 * SWR-based save data hook. Drop-in replacement for useSaveStore selectors.
 * Usage: const { save } = useSave();
 *        const player = save?.player ?? DEFAULT_PLAYER;
 */
export function useSave() {
  const record = useRemoteSaveRecord();
  const authState = useSyncExternalStore(subscribeToAuthSnapshot, getAuthSnapshot, getAuthSnapshot);
  const shouldFetch = authState.ready && !!authState.user;
  const saveCacheKey = shouldFetch ? getSaveCacheKey(authState.user!.uid) : null;

  const { data, error, isLoading, mutate } = useSWR<CoreSaveData | null>(
    saveCacheKey,
    () => fetchSave(authState.user!.uid),
    {
      revalidateOnFocus: false,
      dedupingInterval: 2000,
    },
  );

  return { save: data ?? null, record, isLoading: !authState.ready || (shouldFetch && isLoading), error, mutate };
}

/**
 * Optimistically update SWR cache with new save data.
 * Called after canonical Engine dispatch responses.
 */
export function mutateSave(data?: CoreSaveData | null, revalidate = false) {
  const user = getCurrentAuthUser();
  if (!user) return Promise.resolve(null);
  if (data === undefined) {
    return revalidate
      ? globalMutate(getSaveCacheKey(user.uid))
      : Promise.resolve(null);
  }
  return globalMutate(getSaveCacheKey(user.uid), data, { revalidate });
}

/** Read the save from Engine and publish it, unlike a bare revalidation this rejects when the read fails. */
export async function reloadSave(): Promise<CoreSaveData | null> {
  const uid = getCurrentAuthUser()?.uid;
  if (!uid) throw new Error('Not authenticated.');
  const save = await fetchSave(uid);
  if (getCurrentAuthUser()?.uid !== uid) throw new Error('Discarded a response for a previous authenticated user.');
  await mutateSave(save, false);
  return save;
}

export function setCachedSave(save: CoreSaveData | null) {
  void mutateSave(normalizeEngineSave(save), false);
}
