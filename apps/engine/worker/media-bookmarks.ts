// Media bookmarks: finished adventure media a player keeps in one save. UserStateDO stores only the relation;
// the task in AdventureMedia decides ownership, title and link on every read.

import { NotAvailable } from './adventure-slots.ts';
import { mediaResult } from './media-assets.ts';
import type { MediaJob } from './media-model.ts';
import { runOperationStage, StateConflict, withUserStateStub } from './operation-store.ts';
import type { AdventureSlot, MediaBookmark } from './user-state-do.ts';

const MAX_READ_ATTEMPTS = 4;

/** Whether a task finished and its file is still stored, checked in the bucket that serves it. */
async function hasAsset(env: Env, job: MediaJob): Promise<boolean> {
  if (job.status !== 'completed') return false;
  if (job.fixed_asset) {
    // A path without its first slash is from before worlds named these files, and no page can open it.
    if (!job.fixed_asset.startsWith('/')) return false;
    // Any path outside /r2/ is a file of the website itself, which Engine cannot look up.
    return !job.fixed_asset.startsWith('/r2/') || Boolean(await env.GS_ASSETS.head(decodeURIComponent(job.fixed_asset.slice('/r2/'.length))));
  }
  return job.asset_key !== null && Boolean(await env.ANIFY_MEDIA_ASSETS?.head(job.asset_key));
}

export async function listMediaBookmarks(env: Env, uid: string, origin: string) {
  return withUserStateStub(env.USER_STATE, uid, async (stub) => {
    let stored = await stub.getMediaBookmarksJson();
    for (let attempt = 0; attempt < MAX_READ_ATTEMPTS; attempt += 1) {
      const { active, bookmarks } = JSON.parse(stored) as { active: AdventureSlot | null; bookmarks: Array<MediaBookmark & { createdAt: number }> };
      const found: MediaJob[] = bookmarks.length ? await env.ADVENTURE_MEDIA!.getByName(uid).getMany(bookmarks.map(({ taskId }) => taskId)) : [];
      const jobs = new Map(found.map((job) => [job.task_id, job]));
      // shortcut: one storage lookup per bookmark, page this route if players keep hundreds in one save.
      const items = await Promise.all(bookmarks.map(async ({ taskId, sourceSessionId, kind, createdAt }) => {
        const job = jobs.get(taskId);
        const trusted = job?.adventure_session_id === sourceSessionId ? job : undefined;
        return {
          taskId,
          sourceSessionId,
          createdAt: new Date(createdAt).toISOString(),
          kind,
          summary: trusted?.summary ?? '',
          url: trusted && await hasAsset(env, trusted)
            ? (await mediaResult(trusted, uid, env.ANIFY_MEDIA_ORIGIN ?? origin, env.ANIFY_MEDIA_SIGNING_KEY!)).url
            : null,
        };
      }));
      // A switch, reset or cancel during the media reads shows up here: sessions and companions are never reused.
      const current = await stub.getMediaBookmarksJson();
      if (current === stored) return { active, items };
      stored = current;
    }
    throw new StateConflict('slot_changed', 'Bookmarks kept changing while they were read; read them again.');
  });
}

export async function setMediaBookmark(env: Env, uid: string, operationId: string, input: {
  active: AdventureSlot | null;
  sourceSessionId: string;
  taskId: string;
  saved: boolean;
}): Promise<{ saved: boolean }> {
  const { active, sourceSessionId, taskId, saved } = input;
  return runOperationStage({
    namespace: env.USER_STATE,
    uid,
    operationId,
    stage: 'media-bookmark',
    arguments: { ...input },
    expectedActive: active,
    // Any commit, switch or reset during the reads below changes the version, so the commit fails and all checks run again.
    execute: async (state) => {
      const stored = (await state.getMediaBookmarks()).find((entry) => entry.taskId === taskId && entry.sourceSessionId === sourceSessionId);
      if (!saved && stored) {
        state.setMediaBookmark(stored, false);
        return { saved };
      }
      const job: MediaJob | null = await env.ADVENTURE_MEDIA!.getByName(uid).get(taskId);
      if (job?.adventure_session_id !== sourceSessionId) throw new NotAvailable('media_not_found');
      if (saved) {
        if (state.save?.game.adventure?.sessionId !== sourceSessionId) {
          throw new StateConflict('adventure_session_changed', 'Only media of the running adventure can be saved.');
        }
        if (!await hasAsset(env, job)) throw new StateConflict('media_not_ready', 'This media task has no finished file.');
        state.setMediaBookmark({ taskId, sourceSessionId, kind: job.kind }, true);
      }
      return { saved };
    },
  });
}
