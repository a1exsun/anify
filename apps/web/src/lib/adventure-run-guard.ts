export interface AdventureOpeningAttempt {
  kind: "start" | "opening";
  scope: string;
  sessionId?: string;
}

export interface AdventureOpeningFailure {
  message: string;
  scope: string;
}

/** The bare Anify-GM invocation that opens, resumes or attaches an adventure without a player action. */
export const ANIFY_GM_INVOCATION = "@anify-GM";

const RUN_KEY_PREFIX = "anify.adventure-run:";
const FAILURE_PREFIX = "anify.adventure-run-failure:";

/**
 * A GM run must still open this adventure, or bind Campaign 0 (whose opening Engine
 * committed) to its Web thread so the GM presents that opening before the player acts.
 */
export function adventureAwaitsGmRun(
  adventure: { phase: string; campaignZero: boolean; gmThreadId: string | null } | null | undefined,
): boolean {
  return !adventure || adventure.phase === "opening" || (adventure.campaignZero && !adventure.gmThreadId);
}

export function adventureRunRequiresExplicitRetry(status: string): boolean {
  return status === "failed" || status === "cancelled";
}

function runStorageKey(attempt: AdventureOpeningAttempt): string {
  return `${RUN_KEY_PREFIX}${attempt.scope}`;
}

function failureStorageKey(scope: string): string {
  return `${FAILURE_PREFIX}${scope}`;
}

export function getAdventureRunIdempotencyKey(
  storage: Storage,
  attempt: AdventureOpeningAttempt,
  createId: () => string = () => crypto.randomUUID(),
): string {
  const storageKey = runStorageKey(attempt);
  const existing = storage.getItem(storageKey);
  if (existing) return existing;

  const prefix = attempt.kind === "start"
    ? "adventure-start"
    : `adventure-opening-${attempt.sessionId ?? "unknown"}`;
  const created = `${prefix}-${createId()}`;
  storage.setItem(storageKey, created);
  return created;
}

export function clearAdventureRunIdempotencyKey(storage: Storage, attempt: AdventureOpeningAttempt): void {
  storage.removeItem(runStorageKey(attempt));
}

/** @internal Exported only for focused opening failure tests. */
export function getAdventureOpeningFailure(storage: Storage, scope: string): AdventureOpeningFailure | null {
  const message = storage.getItem(failureStorageKey(scope));
  return message ? { scope, message } : null;
}

export function setAdventureOpeningFailure(storage: Storage, failure: AdventureOpeningFailure): void {
  storage.setItem(failureStorageKey(failure.scope), failure.message);
}

export function clearAdventureOpeningFailure(storage: Storage, scope: string): void {
  storage.removeItem(failureStorageKey(scope));
}

export function reconcileAdventureOpeningFailureScope(
  storage: Storage,
  targetScope: string,
  relatedScopes: readonly string[] = [],
): AdventureOpeningFailure | null {
  const current = getAdventureOpeningFailure(storage, targetScope);
  if (current) return current;

  for (const sourceScope of relatedScopes) {
    if (sourceScope === targetScope) continue;
    const related = getAdventureOpeningFailure(storage, sourceScope);
    if (!related) continue;

    clearAdventureOpeningFailure(storage, sourceScope);
    const migrated = { ...related, scope: targetScope };
    setAdventureOpeningFailure(storage, migrated);
    return migrated;
  }

  return null;
}
