const RESET_WORLD_ONBOARDING_STORAGE_KEY = "anify.reset-world-onboarding";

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

export function markResetWorldOnboardingPending(): void {
  getSessionStorage()?.setItem(RESET_WORLD_ONBOARDING_STORAGE_KEY, "1");
}

export function isResetWorldOnboardingPending(): boolean {
  return getSessionStorage()?.getItem(RESET_WORLD_ONBOARDING_STORAGE_KEY) === "1";
}

export function clearResetWorldOnboarding(): void {
  getSessionStorage()?.removeItem(RESET_WORLD_ONBOARDING_STORAGE_KEY);
}
