import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useCodexConversation } from '@/hooks/useCodexConversation';
import { useAppI18n } from '@/i18n/useAppI18n';
import { ADVENTURE_MEDIA_SKILLS } from '@/lib/codex-shell/adventure-media';
import { api } from '@/lib/api';
import { cancelCodexRun } from '@/lib/codex-shell/client';
import { publicCodexRunFailureMessage } from '@/lib/codex-shell/errors';
import { latestIllustration } from '@/lib/adventure-illustration';
import { isPendingMediaTask } from '@/lib/adventure-media-list';
import { useRecentAdventureMedia } from '@/lib/adventure-media-state';

type MediaKind = 'image' | 'video';
const MEDIA_PLUGINS = ['anify-gm'];

function useMediaSubmission(sessionId: string | null, kind: MediaKind, refresh: () => void) {
  const { user } = useAuth();
  const { language, t } = useAppI18n();
  const scope = `${user?.uid ?? ''}:${sessionId ?? ''}`;
  const [attempt, setAttempt] = useState<{ scope: string; startedAt: number | null; error: string | null } | null>(null);
  const thread = useMemo(() => ({ id: `gm:media:${sessionId}:${kind}` }), [sessionId, kind]);
  const checks = useRef<number[]>([]);
  // Checks still due belong to this page and session only.
  useEffect(() => () => checks.current.splice(0).forEach((timer) => window.clearTimeout(timer)), [scope]);
  const conversation = useCodexConversation({
    plugins: MEDIA_PLUGINS,
    thread,
    enabled: !!user && !!sessionId,
    onRunCompleted: () => {
      refresh();
      // The engine enqueues while the run streams, so the task can land a moment
      // after the run completes; check briefly until the card exists.
      checks.current.push(...[1000, 3000, 6000].map((delay) => window.setTimeout(refresh, delay)));
    },
  });
  const currentAttempt = attempt?.scope === scope ? attempt : null;
  const submitting = conversation.streaming || currentAttempt?.startedAt != null;

  async function submit() {
    if (!user || !sessionId || submitting || conversation.historyLoading) return;
    const request = { scope, startedAt: Date.now(), error: null };
    setAttempt(request);
    let error: string | null = null;
    try {
      const record = await conversation.sendMessage(ADVENTURE_MEDIA_SKILLS[kind], {
        onAccepted: refresh,
        onAttached: () => {
          error = t('adventure.media.submissionRunning');
        },
      });
      // A cancel is the player's own action, not a submission failure.
      if (record && record.status !== 'completed' && record.status !== 'cancelled') {
        throw new Error(record.error ? publicCodexRunFailureMessage(record.error, language) : t('adventure.media.submissionFailed'));
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    } finally {
      setAttempt((current) => current === request ? { ...request, startedAt: null, error } : current);
    }
  }

  async function cancelRun(): Promise<void> {
    const runId = conversation.activeRunId;
    if (!runId) return;
    try {
      await cancelCodexRun(runId);
    } catch {
      // The run may already have finished; the engine task cancel still applies.
    }
    // A cancelled runtime stops answering the stream, so its terminal event may
    // never arrive; drop the local subscription instead of waiting on it.
    conversation.abortActiveRun();
  }

  function clearError(): void {
    setAttempt((current) => (current?.scope === scope ? { ...current, error: null } : current));
  }

  /** Drop the local "submitting" latch, e.g. after the player cancelled the turn. */
  function finishAttempt(): void {
    setAttempt((current) => (current?.scope === scope ? { ...current, startedAt: null } : current));
  }

  return {
    submit,
    cancelRun,
    clearError,
    finishAttempt,
    submitting,
    recovering: conversation.recovering,
    startedAt: currentAttempt?.startedAt ?? null,
    error: currentAttempt?.error ?? null,
  };
}

export function useAdventureMedia(
  sessionId: string | null,
  canGenerate: Record<MediaKind, boolean>,
  awaitingIllustration = false,
  externalBusy = false,
) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const image = useMediaSubmission(sessionId, 'image', () => { void refresh(); });
  const video = useMediaSubmission(sessionId, 'video', () => { void refresh(); });
  const { tasks: allTasks, error, refresh, isLoading } = useRecentAdventureMedia(sessionId, image.submitting || video.submitting, awaitingIllustration);
  const tasks = allTasks.filter((task) => !task.illustration);
  // The shell allows one run per user and answers a second one with 429. A task that
  // only renders in Engine holds no run, so it blocks its own kind but not the other.
  const anySubmitting = image.submitting || video.submitting;

  async function cancel(taskId: string): Promise<void> {
    if (cancellingId) return;
    setCancellingId(taskId);
    const task = tasks.find((item) => item.task_id === taskId);
    // A cancel must not leave the previous failure notice on screen.
    image.clearError();
    video.clearError();
    try {
      // Stop the model turn that is still rendering this card, then the task.
      await (task?.kind === 'video' ? video : image).cancelRun();
      await api.request(`/v1/adventure-media/${taskId}/cancel`, { method: 'POST' });
      // The runtime stops answering the cancelled run, so its stream may end
      // without a terminal event; clear the latch instead of waiting on it.
      image.finishAttempt();
      video.finishAttempt();
      refresh();
    } catch {
      // The card keeps its state; the global error banner already explains the failure.
    } finally {
      setCancellingId(null);
    }
  }

  const controls = (kind: MediaKind, submission: typeof image) => {
    const pending = tasks.find((task) => task.kind === kind && isPendingMediaTask(task));
    const busy = submission.submitting || !!pending;
    const disabled = !canGenerate[kind] || busy || submission.recovering
      || anySubmitting || externalBusy;
    return {
      ...submission,
      busy,
      disabled,
      pending,
      generate: () => { if (!disabled) void submission.submit(); },
    };
  };
  return {
    tasks,
    /** A submission holds the player's only Shell run, or may still turn out to; rendering never does. */
    holdsRun: anySubmitting || image.recovering || video.recovering,
    illustration: latestIllustration(allTasks, true),
    illustrationTask: latestIllustration(allTasks),
    cancel,
    cancellingId,
    // A list that failed is asked for again and again, which must not take the player back to the end of the story each time.
    historyLoading: isLoading && !error,
    listError: error,
    image: controls('image', image),
    video: controls('video', video),
  };
}
