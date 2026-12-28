import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { create } from 'zustand';

import { useAuth } from '@/contexts/AuthContext';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { useWorld } from '@/contexts/WorldContext';
import { usePublishedCharacters } from '@/hooks/useContacts';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { ApiRequestError } from '@/lib/api-error';
import { createIdempotencyKey } from '@/lib/idempotency';
import { fetchFromServer } from '@/lib/fetchFromServer';
import { reloadSave } from '@/hooks/useSave';
import { freshOpening } from './painting';
import { getActiveAdventure, getPaintingState, getRemoteSaveRecord, getRemoteSaveSignal, parseRemoteSaveEnvelope } from '@/lib/remote-save-v2';
import type { CoreSaveData } from '@/types/engine';
import type { WorldSummary } from '@anify/module-contract';
import type { ListedCharacter } from '@anify/module-contract/character';
import { AdventureEntryError, createMutationGate, type MutationStatus } from './mutation-gate';
import { dismissRefusal, showRefusal } from './refusal-notice';
import { errorCode } from './refusals';
import { parseWorlds } from './responses';

// Entering or leaving remounts the whole GM session subtree, so progress must outlive components.
const useMutationStatus = create<MutationStatus>(() => ({ signature: null, busy: false, error: null }));
const run = createMutationGate(
  () => createIdempotencyKey('adventure-entry'),
  (status) => useMutationStatus.setState(status),
);

async function post(path: string, body: Record<string, string | null>, idempotencyKey: string, signal: AbortSignal): Promise<unknown> {
  return api.request(path, {
    method: 'POST',
    body: JSON.stringify(body),
    idempotencyKey,
    signal,
    suppressGlobalError: true,
  });
}

/** Forget the previous failure when the player opens the selector again. */
export function clearAdventureEntryError(): void {
  useMutationStatus.setState({ error: null });
}

/** True from the choice of a world until its save has arrived or the entry has failed. */
export function useEntering(): boolean {
  return useMutationStatus(({ busy, signature }) => busy && !!signature?.includes(':enter:'));
}

/** What Studio answers for a draft that can be tried. */
interface DraftTrial {
  worldId: string;
  name: Record<'zh' | 'en', string>;
  description: Record<'zh' | 'en', string>;
  coverImage?: string;
}

export interface AdventureEntryState {
  /** The draft of the link comes first. */
  worlds: WorldSummary[];
  /** The world of the link, or null when it cannot be tried. */
  draft: WorldSummary | null | undefined;
  /** Everybody who can come along. Undefined until the list has been read. */
  characters: ListedCharacter[] | undefined;
  loading: boolean;
  busy: boolean;
  error: string | null;
  /** Resolves once the page has the save of that adventure. */
  enter: (input: { worldId: string; characterId: string }) => Promise<void>;
  startPrologue: () => Promise<string>;
  leave: () => Promise<void>;
  retry: () => void;
}

export function useAdventureEntry(draftId?: string): AdventureEntryState {
  const { t, language } = useAppI18n();
  const { user } = useAuth();
  const { loadWorld } = useWorld();
  const { streaming } = useGmConversation();
  const { mutate } = useSWRConfig();
  const status = useMutationStatus();
  const uid = user?.uid ?? null;
  const worldsPath = `/v1/worlds?language=${language}`;
  const worldsKey = uid ? `${worldsPath}#${uid}` : null;

  const worlds = useSWR(
    worldsKey,
    async () => parseWorlds(await api.request(worldsPath, { suppressGlobalError: true })),
    { revalidateOnFocus: false },
  );
  // The author changes the draft in another tab, and each change is another world. So coming back asks again.
  const trial = useSWR(draftId ? ['draft-world', draftId] : null, async () => {
    const response = await fetchFromServer(`${import.meta.env.VITE_STUDIO_ORIGIN}/world/${draftId}/trial`, { cache: 'no-store' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as DraftTrial;
  });
  const characters = usePublishedCharacters(true);

  const { mutate: reloadTrial } = trial;
  const { mutate: reloadCharacters } = characters;
  const refreshLists = useCallback(() => {
    void mutate(worldsKey);
    void reloadCharacters();
    void reloadTrial();
  }, [mutate, reloadCharacters, reloadTrial, worldsKey]);

  const perform = useCallback(async <T,>(
    signature: string,
    request: (idempotencyKey: string, signal: AbortSignal) => Promise<T>,
    settle: (result: T) => void | Promise<void>,
  ): Promise<T> => {
    // The player acted on this account and save; switching either one cancels the write.
    const signal = getRemoteSaveSignal();
    dismissRefusal();
    try {
      return await run(`${uid}:${signature}`, (key) => request(key, signal), async (result) => {
        await settle(result);
        // After any completed change, repeating an older failed one must run again: replaying it would do nothing.
        run.beginRead('')();
      });
    } catch (error) {
      refreshLists();
      // The page no longer shows its real slot; resynchronize and let the player decide again.
      if (uid && (errorCode(error) === 'outOfSync' || (error instanceof ApiRequestError && error.status === 409))) {
        showRefusal(uid, errorCode(error) ?? 'outOfSync');
        void reloadSave().catch(() => undefined);
      }
      throw error;
    }
  }, [refreshLists, uid]);

  const synchronize = useCallback(async (matches: (save: CoreSaveData | null) => boolean) => {
    const save = await reloadSave();
    const signal = getRemoteSaveSignal();
    if (save) await loadWorld(save.worldId);
    // The account or save may have changed again while the world loaded.
    if (signal.aborted || !matches(save)) throw new AdventureEntryError('outOfSync');
  }, [loadWorld]);

  const enter = useCallback(({ worldId, characterId }: { worldId: string; characterId: string }) => (
    perform(`enter:${worldId}:${characterId}:${language}`, async (key, signal) => {
      if (streaming) throw new AdventureEntryError('turnRunning');
      await post('/v1/player/adventure/enter', { worldId, characterId, language }, key, signal);
    }, () => synchronize((save) => save?.worldId === worldId && save.companion?.id === characterId))
  ), [language, perform, streaming, synchronize]);

  const startPrologue = useCallback(() => perform('prologue', async (key, signal) => {
    if (streaming) throw new AdventureEntryError('turnRunning');
    const result = parseRemoteSaveEnvelope(await post('/v1/player/prologue', { active: null }, key, signal));
    const started = result.record?.game.adventure;
    return result.record?.uid === uid && started && started.prologueStep !== null ? started.sessionId : '';
  }, async (sessionId) => {
    // Engine can replay a key or return a newer save. Only the exact new opening may play.
    const save = await reloadSave();
    if (getRemoteSaveRecord()?.uid !== uid || !freshOpening(save, sessionId, getPaintingState())) {
      throw new AdventureEntryError('outOfSync');
    }
  }), [perform, streaming, uid]);

  const leave = useCallback(() => {
    // Leave the adventure this page shows, never one another device has switched to since.
    const shown = getActiveAdventure();
    return perform(`leave:${JSON.stringify(shown)}`, async (key, signal) => {
      if (streaming) throw new AdventureEntryError('turnRunning');
      if (shown) await post('/v1/player/adventure/leave', { ...shown }, key, signal);
    }, () => synchronize((save) => !save?.companion));
  }, [perform, streaming, synchronize]);

  const retry = useCallback(() => {
    refreshLists();
    // A write whose answer was lost may have changed the save, which decides what the selector offers.
    void run(`${uid}:retry`, reloadSave, () => undefined).catch(() => undefined);
  }, [refreshLists, uid]);

  const ownStatus = uid && status.signature?.startsWith(`${uid}:`) ? status : null;
  const cause = ownStatus?.error ?? characters.error ?? worlds.error ?? trial.error;
  const code = errorCode(cause);
  let error: string | null = null;
  if (code) {
    error = t(`adventureEntry.error.${code}`);
  } else if (cause) {
    error = t('adventureEntry.error.requestFailed', { message: cause instanceof Error ? cause.message : String(cause) });
  }

  const draft = trial.data && {
    id: trial.data.worldId,
    name: t('exploreUe.draft', { name: trial.data.name[language] }),
    description: trial.data.description[language],
    coverImage: trial.data.coverImage,
    type: 'campaign' as const,
    available: true,
    // The player signs only when submitting.
    author: '',
  };
  return {
    worlds: [...(draft ? [draft] : []), ...(worlds.data ?? [])],
    draft,
    characters: characters.data,
    busy: !!ownStatus?.busy,
    // The way back to reality must not wait for the lists.
    loading: !!ownStatus?.busy || trial.isValidating || ((worlds.isLoading || characters.isLoading) && !getActiveAdventure()),
    error,
    startPrologue,
    enter,
    leave,
    retry,
  };
}
