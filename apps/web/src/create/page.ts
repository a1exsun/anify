import type { Draft } from './drafts.ts';

/** The drafts with a page of their own, in which the AI runs code. */
export type PageKind = Exclude<Draft['kind'], 'character'>;

/** The most that the AI gets to read of one run, as in Studio. */
const MAX_TEXT = 100_000;
const MAX_PICTURES = 4;
const MAX_PICTURE = 700_000;
const JPEG = /^\/9j\/[A-Za-z0-9+/]+={0,2}$/;
const PHOTO = /^pictures\/photo-\d{1,3}\.jpg$/;

/** Why no photo came into the world. `not_saved` also stands for every answer that makes no sense. */
const PHOTO_FAILURES = ['too_many', 'too_large', 'unreadable', 'full', 'not_saved'] as const;
export type PhotoFailure = typeof PHOTO_FAILURES[number];

/** `trial`: the player can enter the draft now. */
interface State { issues: string[]; trial: boolean }
export type RunResult = State & { type: 'result'; id: string; ok: boolean; text: string; pictures: string[] };
type Added = State & { type: 'added'; id: string; paths: string[]; error?: PhotoFailure };
export type PageMessage =
  /** `built` is false for a draft that is still empty. */
  | State & { type: 'ready'; built: boolean }
  | RunResult
  | Added;

const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];

function written(result: object): string {
  try {
    const text = JSON.stringify(result);
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (cut off here, return or log less)` : text;
  } catch {
    return 'The value that the code returned can not be passed on. Return less.';
  }
}

/** Reads what the page of the draft says. The code of the AI runs there and can say anything, so nothing in it is trusted. */
export function readPageMessage(data: unknown): PageMessage | undefined {
  const { type, id, version, value, error, logs, ms, paths, pictures, ...rest } = (data ?? {}) as Record<string, unknown>;
  const state = { issues: texts(rest.issues), trial: rest.trial === true };
  if (type === 'anify.draft.ready') return { type: 'ready', built: typeof version === 'number' && version > 0, ...state };
  if (typeof id !== 'string') return undefined;
  if (type === 'anify.draft.added') {
    const added = texts(paths).filter((path) => PHOTO.test(path));
    const failed = Boolean(error) || !added.length;
    return { type: 'added', id, paths: added, error: failed ? PHOTO_FAILURES.find((code) => code === error) ?? 'not_saved' : undefined, ...state };
  }
  if (type !== 'anify.draft.result') return undefined;
  return {
    type: 'result', id, ok: !error, ...state,
    text: written({ value, error: error ? String(error) : undefined, logs: texts(logs), ms: Number(ms), issues: state.issues }),
    pictures: texts(pictures).filter((picture) => picture.length <= MAX_PICTURE && JPEG.test(picture)).slice(0, MAX_PICTURES),
  };
}

/** Studio writes the issues for the AI. The first that fits says it for the player. */
const PROBLEMS = {
  room: [
    [/still empty|shows nothing/, 'empty'],
    [/preview\.jpg/, 'cover'],
    [/^room\.json: (name|description|id)\b/, 'name'],
    [/spawn/, 'place'],
    [/maximum|must be less|too large/, 'size'],
  ],
  world: [
    [/still empty/, 'empty'],
    [/is not used in/, 'unused'],
    [/maximum|too (big|large)/i, 'size'],
    [/^pictures\/|coverImage|names \S+, which/, 'picture'],
    [/worldId|metadata\.world\.(id|name|description)\b/, 'name'],
    [/prologue|quests|campaigns/, 'story'],
    [/metadata\.(areas|realms|regions)/, 'map'],
    [/metadata\.characters/, 'people'],
    [/metadata\.(enemies|grimoire)/, 'enemies'],
  ],
} as const;
type Problem<Kind extends PageKind> = typeof PROBLEMS[Kind][number][1] | 'detail';

export const problemsOf = <Kind extends PageKind>(kind: Kind, issues: string[]): Problem<Kind>[] =>
  [...new Set(issues.map((issue): Problem<Kind> => PROBLEMS[kind].find(([pattern]) => pattern.test(issue))?.[1] ?? 'detail'))];
