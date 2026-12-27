export interface AdventureOpeningFailure {
  message: string;
  scope: string;
}

/** The bare Anify-GM invocation that opens, resumes or attaches an adventure without a player action. */
export const ANIFY_GM_INVOCATION = "@anify-GM";

const RUN_KEY_PREFIX = "anify.adventure-run:";
const FAILURE_PREFIX = "anify.adventure-run-failure:";

/**
 * A GM run must still open this adventure, or bind a prologue (whose opening Engine
 * committed) to its Web thread so the GM presents that opening before the player acts.
 */
export function adventureAwaitsGmRun(
  adventure: { phase: string; prologueStep: number | null; gmThreadId: string | null } | null | undefined,
): boolean {
  return !adventure || adventure.phase === "opening" || (adventure.prologueStep !== null && !adventure.gmThreadId);
}

function failureStorageKey(scope: string): string {
  return `${FAILURE_PREFIX}${scope}`;
}

export function getAdventureRunIdempotencyKey(storage: Storage, scope: string): string {
  const storageKey = RUN_KEY_PREFIX + scope;
  const existing = storage.getItem(storageKey);
  if (existing) return existing;
  const created = `adventure-${crypto.randomUUID()}`;
  storage.setItem(storageKey, created);
  return created;
}

export function clearAdventureRunIdempotencyKey(storage: Storage, scope: string): void {
  storage.removeItem(RUN_KEY_PREFIX + scope);
}

export function getAdventureOpeningFailure(storage: Storage, scope: string): AdventureOpeningFailure | null {
  const message = storage.getItem(failureStorageKey(scope));
  return message ? { scope, message } : null;
}

/** The failed run keeps its key, so the next attempt needs a new one. */
export function setAdventureOpeningFailure(storage: Storage, failure: AdventureOpeningFailure): void {
  clearAdventureRunIdempotencyKey(storage, failure.scope);
  storage.setItem(failureStorageKey(failure.scope), failure.message);
}

export function clearAdventureOpeningFailure(storage: Storage, scope: string): void {
  storage.removeItem(failureStorageKey(scope));
}
