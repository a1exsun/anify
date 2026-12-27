import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { create } from 'zustand';

import { useAuth } from '@/contexts/AuthContext';
import { useGmConversation } from '@/contexts/GmConversationContext';
import { useWorld } from '@/contexts/WorldContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { ApiRequestError } from '@/lib/api-error';
import { createIdempotencyKey } from '@/lib/idempotency';
import { fetchFromServer } from '@/lib/fetchFromServer';
import { reloadSave } from '@/hooks/useSave';
import { freshOpening } from './painting';
import { getActiveAdventure, getPaintingState, getRemoteSaveRecord, getRemoteSaveSignal, parseRemoteSaveEnvelope } from '@/lib/remote-save-v2';
import type { AdventureCompanion, CoreSaveData } from '@/types/engine';
import type { WorldSummary } from '@anify/module-contract';
import { AdventureEntryError, createMutationGate, type MutationStatus } from './mutation-gate';
import { dismissRefusal, showRefusal } from './refusal-notice';
import { errorCode } from './refusals';
import { parseCompanion, parseWorlds, type CompanionsState } from './responses';
import { COMPANIONS_PATH, fetchCompanions, getCompanionsKey, reloadActiveSlot } from './sync';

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
  companions: AdventureCompanion[];
  active: CompanionsState['active'];
  loading: boolean;
  busy: boolean;
  error: string | null;
  createCompanion: (input: { name: string; description: string }) => Promise<AdventureCompanion>;
  /** Resolves once the save and companions match Engine; entering the active adventure only resynchronizes. */
  enter: (input: { worldId: string; companionId: string }) => Promise<void>;
  startPrologue: () => Promise<string>;
  leave: () => Promise<void>;
  retry: () => void;
}

export function useAdventureEntry(draftId?: string): AdventureEntryState {
  const { t, language } = useAppI18n();
  const { user } = useAuth();
  const { loadWorld } = useWorld();
  const { streaming } = useGmConversation();
  const { cache, mutate } = useSWRConfig();
  const status = useMutationStatus();
  const uid = user?.uid ?? null;
  const worldsPath = `/v1/worlds?language=${language}`;
  const worldsKey = uid ? `${worldsPath}#${uid}` : null;
  const companionsKey = uid ? getCompanionsKey(uid) : null;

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
  // Another device may have switched a moment ago, so every opening reads the active slot again.
  const companions = useSWR(companionsKey, fetchCompanions, { revalidateOnFocus: false, dedupingInterval: 0 });

  const { mutate: reloadTrial } = trial;
  const refreshLists = useCallback(() => {
    void mutate(worldsKey);
    void mutate(companionsKey);
    void reloadTrial();
  }, [companionsKey, mutate, reloadTrial, worldsKey]);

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
        void reloadActiveSlot().catch(() => undefined);
      }
      throw error;
    }
  }, [refreshLists, uid]);

  const readCompanions = useCallback(async () => {
    const cached = companionsKey ? cache.get(companionsKey)?.data as CompanionsState | undefined : undefined;
    return cached ?? fetchCompanions();
  }, [cache, companionsKey]);

  const synchronize = useCallback(async (
    matches: (active: CompanionsState['active'], save: CoreSaveData | null) => boolean,
  ) => {
    const { active, save } = await reloadActiveSlot();
    const signal = getRemoteSaveSignal();
    if (save) await loadWorld(save.worldId);
    // The account or save may have changed again while the world loaded.
    if (signal.aborted || !matches(active, save)) throw new AdventureEntryError('outOfSync');
  }, [loadWorld]);

  const createCompanion = useCallback((input: { name: string; description: string }) => {
    const name = input.name.trim();
    const description = input.description.trim();
    return perform(`create:${JSON.stringify([name, description])}`, async (key, signal) => {
      if (!name || name.length > 40 || !description || description.length > 500) {
        throw new AdventureEntryError('invalidCompanion');
      }
      return parseCompanion(await post(COMPANIONS_PATH, { name, description }, key, signal));
    }, async (companion) => {
      await mutate(companionsKey, (current?: CompanionsState) => ({
        active: current?.active ?? null,
        companions: [...(current?.companions ?? []).filter(({ id }) => id !== companion.id), companion],
      }), { revalidate: false });
    });
  }, [companionsKey, mutate, perform]);

  const enter = useCallback(({ worldId, companionId }: { worldId: string; companionId: string }) => (
    perform(`enter:${worldId}:${companionId}:${language}`, async (key, signal) => {
      if (streaming) throw new AdventureEntryError('turnRunning');
      const { active } = await readCompanions();
      if (active?.worldId === worldId && active.companionId === companionId) return;
      await post('/v1/player/adventure/enter', { worldId, companionId, language }, key, signal);
    }, () => synchronize((active, save) => (
      active?.worldId === worldId && active.companionId === companionId
      && save?.worldId === worldId && save.companion?.id === companionId
    )))
  ), [language, perform, readCompanions, streaming, synchronize]);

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
      const { active } = await readCompanions();
      if (!active) return;
      if (active.worldId !== shown?.worldId || active.companionId !== shown.companionId) {
        throw new AdventureEntryError('outOfSync');
      }
      await post('/v1/player/adventure/leave', { ...shown }, key, signal);
    }, () => synchronize((active, save) => !active && !save?.companion));
  }, [perform, readCompanions, streaming, synchronize]);

  const retry = useCallback(() => {
    void mutate(worldsKey);
    void reloadTrial();
    // A write whose answer was lost may have changed the save, which decides what the selector offers.
    void run(`${uid}:retry`, async () => {
      const state = await fetchCompanions();
      await mutate(companionsKey, state, { revalidate: false });
      // Publishing the save of another adventure remounts the page and closes the selector; continuing it does that.
      if (!state.active) await reloadSave();
    }, () => undefined).catch(() => undefined);
  }, [companionsKey, mutate, reloadTrial, uid, worldsKey]);

  const ownStatus = uid && status.signature?.startsWith(`${uid}:`) ? status : null;
  const cause = ownStatus?.error ?? companions.error ?? worlds.error ?? trial.error;
  const code = errorCode(cause);
  let error: string | null = null;
  if (code) {
    error = t(`adventureEntry.error.${code}`);
  } else if (cause) {
    error = t('adventureEntry.error.requestFailed', { message: cause instanceof Error ? cause.message : String(cause) });
  }

  const active = companions.data?.active ?? null;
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
    companions: companions.data?.companions ?? [],
    active,
    // The way back to reality must not wait for the world list.
    busy: !!ownStatus?.busy,
    loading: !!ownStatus?.busy || companions.isLoading || companions.isValidating || trial.isValidating || (worlds.isLoading && !active),
    error,
    startPrologue,
    createCompanion,
    enter,
    leave,
    retry,
  };
}
