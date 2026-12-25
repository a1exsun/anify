import { isMediaAssetUrl } from './codex-shell/adventure-media.ts';
import { outlivesNextRefresh } from './adventure-media-list.ts';
import type { ActiveAdventure } from './remote-save-v2.ts';

/** Finished adventure media the player keeps in one save. Engine signs `url` again on every read. */
export interface MediaBookmark {
  taskId: string;
  sourceSessionId: string;
  createdAt: string;
  kind: 'image' | 'video';
  /** Empty when the task itself is gone. */
  summary: string;
  /** `null` when the file is gone; the bookmark can still be removed. */
  url: string | null;
}

function isBookmark(value: unknown): value is MediaBookmark {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.taskId === 'string' && !!item.taskId
    && typeof item.sourceSessionId === 'string' && !!item.sourceSessionId
    && typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt))
    && (item.kind === 'image' || item.kind === 'video')
    && typeof item.summary === 'string'
    && (item.url === null || (typeof item.url === 'string' && isMediaAssetUrl(item.url)));
}

/** Returns the save the list belongs to as well, because Engine answers for whichever save is active. */
export function parseMediaBookmarks(value: unknown): { active: ActiveAdventure | null; items: MediaBookmark[] } {
  const { active, items } = (value ?? {}) as { active?: ActiveAdventure | null; items?: unknown };
  if ((active !== null && (typeof active?.worldId !== 'string' || typeof active.companionId !== 'string'))
    || !Array.isArray(items) || !items.every(isBookmark)) {
    throw new Error('Engine returned invalid media bookmarks.');
  }
  return { active: active && { worldId: active.worldId, companionId: active.companionId }, items };
}

/** Keep links that stay valid until the next refresh, so a playing video does not restart. */
export function retainBookmarkUrls(previous: MediaBookmark[], next: MediaBookmark[], now: number): MediaBookmark[] {
  const existing = new Map(previous.map((item) => [item.taskId, item.url]));
  return next.map((item) => {
    const url = existing.get(item.taskId);
    return url && item.url && outlivesNextRefresh(url, now) ? { ...item, url } : item;
  });
}
