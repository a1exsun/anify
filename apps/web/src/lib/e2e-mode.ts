export function isE2EMode(): boolean {
  if (!import.meta.env.DEV) {
    return false;
  }

  if (import.meta.env.VITE_E2E === '1') {
    return true;
  }

  try {
    // Dev-only E2E flag fallback for Playwright instrumentation; this browser-only gate cannot live in engine code.
    return typeof window !== 'undefined' && window.localStorage.getItem('anify.e2e') === '1';
  } catch {
    return false;
  }
}
