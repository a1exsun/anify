/** The most that the AI gets to read of one run, as in Studio. */
const MAX_TEXT = 100_000;
const MAX_PICTURES = 4;
const MAX_PICTURE = 700_000;
const JPEG = /^\/9j\/[A-Za-z0-9+/]+={0,2}$/;

export type RoomMessage =
  /** `built` is false for a draft that is still empty. */
  | { type: 'ready'; built: boolean; issues: string[] }
  | { type: 'result'; id: string; ok: boolean; text: string; pictures: string[]; issues: string[] };

const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];

function written(result: object): string {
  try {
    const text = JSON.stringify(result);
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (cut off here, return or log less)` : text;
  } catch {
    return 'The value that the code returned can not be passed on. Return less.';
  }
}

/** Reads what the page of the room says. The code of the AI runs there and can say anything, so nothing in it is trusted. */
export function readRoomMessage(data: unknown): RoomMessage | undefined {
  const { type, id, version, value, error, logs, ms, issues, pictures } = (data ?? {}) as Record<string, unknown>;
  if (type === 'anify.draft.ready') return { type: 'ready', built: typeof version === 'number' && version > 0, issues: texts(issues) };
  if (type !== 'anify.draft.result' || typeof id !== 'string') return undefined;
  return {
    type: 'result', id, ok: !error, issues: texts(issues),
    text: written({ value, error: error ? String(error) : undefined, logs: texts(logs), ms: Number(ms), issues: texts(issues) }),
    pictures: texts(pictures).filter((picture) => picture.length <= MAX_PICTURE && JPEG.test(picture)).slice(0, MAX_PICTURES),
  };
}

type Problem = 'empty' | 'cover' | 'name' | 'place' | 'size' | 'detail';

/** Studio writes the issues for the AI. The first that fits says it for the player. */
const PROBLEMS: [RegExp, Problem][] = [
  [/still empty|shows nothing/, 'empty'],
  [/preview\.jpg/, 'cover'],
  [/^room\.json: (name|description|id)\b/, 'name'],
  [/spawn/, 'place'],
  [/maximum|must be less|too large/, 'size'],
];

export const problemsOf = (issues: string[]): Problem[] => [...new Set(issues.map((issue) => PROBLEMS.find(([pattern]) => pattern.test(issue))?.[1] ?? 'detail'))];
