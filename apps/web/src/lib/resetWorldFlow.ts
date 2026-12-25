const RESET_WORLD_ONBOARDING_STORAGE_KEY = "anify.reset-world-onboarding";
const INTRO_COMPLETED_STORAGE_KEY_PREFIX = "anify.intro-completed";

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function markResetWorldOnboardingPending(): void {
  getSessionStorage()?.setItem(RESET_WORLD_ONBOARDING_STORAGE_KEY, "1");
}

export function isResetWorldOnboardingPending(): boolean {
  return getSessionStorage()?.getItem(RESET_WORLD_ONBOARDING_STORAGE_KEY) === "1";
}

export function clearResetWorldOnboarding(): void {
  getSessionStorage()?.removeItem(RESET_WORLD_ONBOARDING_STORAGE_KEY);
}

// ── Intro completion tracking (localStorage, persists across sessions) ──

function getIntroCompletedStorageKey(uid: string): string {
  return `${INTRO_COMPLETED_STORAGE_KEY_PREFIX}:${uid}`;
}

export function isIntroCompleted(uid: string): boolean {
  const storage = getLocalStorage();
  return storage?.getItem(getIntroCompletedStorageKey(uid)) === "1";
}

export function markIntroCompleted(uid: string): void {
  const storage = getLocalStorage();
  storage?.setItem(getIntroCompletedStorageKey(uid), "1");
}

export function clearIntroCompleted(uid: string): void {
  const storage = getLocalStorage();
  storage?.removeItem(getIntroCompletedStorageKey(uid));
}
