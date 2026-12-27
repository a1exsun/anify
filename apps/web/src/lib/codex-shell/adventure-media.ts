export const ADVENTURE_MEDIA_SKILLS = {
  image: '$anify-adventure-image',
  video: '$anify-adventure-video',
} as const;

export function isAdventureMediaInvocation(input: string): boolean {
  return /^\$(?:anify-gm:)?anify-adventure-(?:image|video)(?:\s|$)/u.test(input.trim());
}

export type AdventureMediaResult = {
  task_id: string;
  kind: 'image' | 'video';
  summary: string;
  error: string | null;
} & ({ status: 'queued' | 'running' | 'failed'; url: null } | { status: 'completed'; url: string });

export function isMediaAssetUrl(url: string): boolean {
  // Loopback http is the local engine's own signed asset route in development;
  // deployed builds only ever produce https URLs, or the path of a file that the world names.
  return /^https:\/\/[^\s]+$/u.test(url) || /^\/(?!\/)[^\\\p{Cc}]+$/u.test(url)
    || /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//u.test(url);
}

export function isAdventureMediaResult(value: unknown): value is AdventureMediaResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const result = value as Record<string, unknown>;
  if (Object.keys(result).length !== 7
    || typeof result.task_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(result.task_id)
    || (result.error !== null && typeof result.error !== 'string')
    || (result.kind !== 'image' && result.kind !== 'video')
    || typeof result.summary !== 'string' || !result.summary.trim() || result.summary.length > 4000
    || typeof result.prompt !== 'string' || !result.prompt.trim() || result.prompt.length > 8000) return false;
  if (result.status === 'queued' || result.status === 'running' || result.status === 'failed') return result.url === null;
  return result.status === 'completed' && typeof result.url === 'string' && isMediaAssetUrl(result.url);
}
