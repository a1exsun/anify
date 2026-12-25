import { useCallback, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';

import { AdventureEntryError, createMutationGate } from '@/adventure-entry/mutation-gate';
import { dismissRefusal, showRefusal } from '@/adventure-entry/refusal-notice';
import { errorCode } from '@/adventure-entry/refusals';
import { reloadActiveSlot } from '@/adventure-entry/sync';
import { useSave } from '@/hooks/useSave';
import { useAppI18n } from '@/i18n/useAppI18n';
import { api } from '@/lib/api';
import { getCurrentAuthUser } from '@/lib/auth/current-user';
import { createIdempotencyKey } from '@/lib/idempotency';
import { parseMediaBookmarks, retainBookmarkUrls, type MediaBookmark } from '@/lib/media-bookmarks';
import { getActiveAdventure, getRemoteSaveSignal, type ActiveAdventure } from '@/lib/remote-save-v2';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';

const BOOKMARKS_PATH = '/v1/player/media-bookmarks';
const REFRESH_MS = 5 * 60 * 1000;
const cacheKey = (scope: string) => `${BOOKMARKS_PATH}#${scope}`;
const run = createMutationGate(() => createIdempotencyKey('media-bookmark'));

/** Read the list for the account and save named by `scope`, or reject. */
async function readBookmarks(scope: string, signal?: AbortSignal): Promise<MediaBookmark[]> {
  const [uid, shown] = JSON.parse(scope) as [string, ActiveAdventure | null];
  if (getCurrentAuthUser()?.uid !== uid) throw new Error('Discarded a request for a previous authenticated user.');
  const { active, items } = parseMediaBookmarks(await api.request(BOOKMARKS_PATH, { signal, suppressGlobalError: true }));
  // Another page or device may have switched; its list must not appear in the save shown here.
  if (active?.worldId !== shown?.worldId || active?.companionId !== shown?.companionId) throw new AdventureEntryError('outOfSync');
  return items;
}

/** The bookmarks of the save this page shows. Nothing is stored in the browser; Engine's list is the only state. */
export function useMediaBookmarks() {
  const { t } = useAppI18n();
  const { record } = useSave();
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const uid = record?.uid ?? null;
  const scope = record ? JSON.stringify([uid, getActiveAdventure()]) : null;
  const { cache, mutate: mutateCache } = useSWRConfig();
  // The cache outlives a mount, so changing the page does not replace links that are still valid.
  const read = useCallback(async (scope: string, signal?: AbortSignal) => {
    const settleFailed = run.beginRead(scope);
    const items = await readBookmarks(scope, signal);
    settleFailed();
    return retainBookmarkUrls(cache.get(cacheKey(scope))?.data as MediaBookmark[] | undefined ?? [], items, Date.now());
  }, [cache]);

  const { data, error, isLoading, mutate } = useSWR(
    scope ? cacheKey(scope) : null,
    () => read(scope!),
    {
      // Links expire after 15 to 30 minutes, and focus covers a page that slept past a refresh.
      refreshInterval: (items) => (items?.length ? REFRESH_MS : 0),
      revalidateOnFocus: true,
      onError: (cause) => { if (errorCode(cause) === 'outOfSync') void reloadActiveSlot().catch(() => undefined); },
    },
  );

  const setSaved = useCallback(async (media: Pick<MediaBookmark, 'taskId' | 'sourceSessionId'>, saved: boolean) => {
    if (!uid || !scope) return;
    const active = getActiveAdventure();
    const signal = getRemoteSaveSignal();
    const body = JSON.stringify({ active, sourceSessionId: media.sourceSessionId, taskId: media.taskId, saved });
    setPendingTaskId(media.taskId);
    dismissRefusal();
    try {
      await run(`${scope}:${body}`, (idempotencyKey) => api.request(BOOKMARKS_PATH, {
        method: 'POST', body, idempotencyKey, signal, suppressGlobalError: true,
      }), async () => {
        // A replayed answer describes the request, not the current state, so only the list decides.
        const items = await read(scope, signal);
        await mutateCache(cacheKey(scope), items, { revalidate: false });
        if (items.some(({ taskId }) => taskId === media.taskId) !== saved) throw new AdventureEntryError('bookmarkChanged');
      });
    } catch (cause) {
      // The player has moved to another save or account, where this result means nothing.
      if (signal.aborted) return;
      const code = errorCode(cause);
      if (code) showRefusal(uid, code);
      else reportGlobalRequestError(cause, { endpoint: BOOKMARKS_PATH });
      if (code === 'outOfSync' || code === 'sessionChanged') void reloadActiveSlot().catch(() => undefined);
      void mutate();
    } finally {
      setPendingTaskId(null);
    }
  }, [mutate, mutateCache, read, scope, uid]);

  const code = errorCode(error);
  return {
    items: data,
    loading: !scope || isLoading,
    error: !error ? null : code ? t(`adventureEntry.error.${code}`)
      : t('adventureEntry.error.requestFailed', { message: error instanceof Error ? error.message : String(error) }),
    retry: () => { void mutate(); },
    pendingTaskId,
    setSaved,
  };
}
