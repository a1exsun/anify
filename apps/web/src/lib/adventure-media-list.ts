import { isAdventureMediaResult, type AdventureMediaResult } from './codex-shell/adventure-media.ts';

export type AdventureMediaTask = AdventureMediaResult & {
  adventure_session_id: string;
  created_at: number;
  updated_at: number;
  illustration?: { operation_id: string; turn_number: number };
};

export function isPendingMediaTask(task: AdventureMediaTask): boolean {
  return task.status === 'queued' || task.status === 'running';
}

/** Discover a task while the GM is running, and keep rendering independent after narration ends. */
export function adventureMediaPollInterval(tasks: AdventureMediaTask[] | undefined, awaitingSubmission: boolean, awaitingIllustration: boolean): number {
  if (awaitingIllustration || tasks?.some((task) => task.illustration && isPendingMediaTask(task))) return 1000;
  if (awaitingSubmission || !tasks || tasks.some(isPendingMediaTask)) return 4000;
  return tasks.some((task) => task.status === 'completed') ? 5 * 60 * 1000 : 0;
}

/** Validate Engine history and order cards chronologically, with pending tasks last. */
export function parseAdventureMediaList(value: unknown, sessionId: string): AdventureMediaTask[] {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { tasks?: unknown }).tasks))
    throw new Error('Invalid adventure media history.');
  const tasks = (value as { tasks: unknown[] }).tasks;
  if (tasks.length > 100) throw new Error('Invalid adventure media history.');
  return tasks.map((item): AdventureMediaTask => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new Error('Invalid adventure media task.');
    const { adventure_session_id, created_at, updated_at, illustration, ...result } = item as Record<string, unknown>;
    if (adventure_session_id !== sessionId || !Number.isSafeInteger(created_at)
      || !Number.isSafeInteger(updated_at) || (created_at as number) < 0
      || (updated_at as number) < (created_at as number) || !isAdventureMediaResult(result))
      throw new Error('Invalid adventure media task.');
    let scene: AdventureMediaTask['illustration'];
    if (illustration !== undefined) {
      if (!illustration || typeof illustration !== 'object' || Array.isArray(illustration)) throw new Error('Invalid illustration metadata.');
      const metadata = illustration as Record<string, unknown>;
      if (result.kind !== 'image' || Object.keys(metadata).length !== 2
        || typeof metadata.operation_id !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/u.test(metadata.operation_id)
        || !Number.isSafeInteger(metadata.turn_number) || (metadata.turn_number as number) < 1) throw new Error('Invalid illustration metadata.');
      scene = { operation_id: metadata.operation_id, turn_number: metadata.turn_number as number };
    }
    return { ...result, adventure_session_id: sessionId, created_at: created_at as number, updated_at: updated_at as number, ...(scene ? { illustration: scene } : {}) };
  }).sort((a, b) => Number(isPendingMediaTask(a)) - Number(isPendingMediaTask(b)) || a.created_at - b.created_at);
}

/**
 * History refreshes every five minutes once idle; renew before that next
 * refresh plus a minute of network/clock margin could cross expiry.
 */
export function outlivesNextRefresh(url: string, now: number): boolean {
  // Public files may use a relative path, which carries no expiry.
  const expires = Number(new URL(url, 'http://relative.invalid').searchParams.get('expires'));
  return Number.isSafeInteger(expires) && expires * 1000 > now + 6 * 60 * 1000;
}

/** Keep mounted media stable while a different task is still being polled. */
export function retainValidMediaUrls(previous: AdventureMediaTask[], next: AdventureMediaTask[], now: number): AdventureMediaTask[] {
  const existing = new Map(previous.map((task) => [task.task_id, task]));
  return next.map((task) => {
    const old = existing.get(task.task_id);
    if (task.status !== 'completed' || old?.status !== 'completed' || old.kind !== task.kind) return task;
    return outlivesNextRefresh(old.url, now) ? { ...task, url: old.url } : task;
  });
}
