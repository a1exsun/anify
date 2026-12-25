import { useCallback, useEffect, useRef, useState } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { adventureMediaPollInterval, parseAdventureMediaList, retainValidMediaUrls, type AdventureMediaTask } from './adventure-media-list';

const MEDIA_KEY = 'adventure-media-history';

/** Read the media list on screen again, from code that does not know its session. */
export function refreshAdventureMedia() {
  return globalMutate((key) => Array.isArray(key) && key[0] === MEDIA_KEY).catch(() => undefined);
}

export function useRecentAdventureMedia(
  sessionId: string | null,
  awaitingSubmission: boolean,
  awaitingIllustration = false,
) {
  const { user } = useAuth();
  const previous = useRef<{ scope: string; tasks: AdventureMediaTask[] } | null>(null);
  const [refreshInterval, setRefreshInterval] = useState(0);
  const { data, error, mutate, isLoading } = useSWR<AdventureMediaTask[]>(
    user && sessionId ? [MEDIA_KEY, user.uid, sessionId] : null,
    async () => {
      const scope = `${user!.uid}:${sessionId}`;
      const incoming = parseAdventureMediaList(await api.request(
        `/v1/adventure-media?adventure_session_id=${encodeURIComponent(sessionId!)}&limit=100`,
        { suppressGlobalError: true },
      ), sessionId!);
      const tasks = retainValidMediaUrls(previous.current?.scope === scope ? previous.current.tasks : [], incoming, Date.now());
      previous.current = { scope, tasks };
      return tasks;
    },
    {
      refreshInterval,
      dedupingInterval: 500,
      revalidateOnFocus: true,
      errorRetryInterval: 5000,
    },
  );
  // SWR plans the next poll only after a poll or when this value changes. Given a function, it would not ask
  // again when a plain refresh finds a task, and the card would stay pending forever.
  const due = adventureMediaPollInterval(data, awaitingSubmission, awaitingIllustration);
  if (due !== refreshInterval) setRefreshInterval(due);
  // SWR exposes refresh failures through error; submission completion must not
  // turn a history-read failure into a failed generation.
  const refresh = useCallback(() => mutate().catch(() => undefined), [mutate]);
  useEffect(() => { if (awaitingIllustration) void refresh(); }, [awaitingIllustration, refresh]);
  return { tasks: data ?? [], error: !!error, refresh, isLoading };
}
