// iOS ends a page that takes too much memory without telling it. So the page notes every second that it is in the scene and in
// front, and removes the note whenever it leaves in a way it can see. A note that is still there tells the next page.
const KEY = 'anify:scene';
/** A phone that was switched off, or whose battery died, leaves a note too. It takes longer to come back. */
const FRESH_MS = 5 * 60_000;

interface SceneNote { stage: string; start: number; last: number }

export function noteScene(stage: string, start: number): () => void {
  if (!import.meta.env.VITE_SENTRY_DSN) return () => {};
  // Some browsers may never report the focus, and then only the visibility counts.
  let focused = false;
  const clear = () => {
    try { localStorage.removeItem(KEY); } catch { /* No storage, no note. */ }
  };
  const note = () => {
    focused ||= document.hasFocus();
    // The app switcher takes the focus while the page is still visible, and the player can close the app from there.
    if (document.visibilityState === 'hidden' || (focused && !document.hasFocus())) return clear();
    try { localStorage.setItem(KEY, JSON.stringify({ stage, start, last: Date.now() } satisfies SceneNote)); } catch { /* As above. */ }
  };
  note();
  const timer = window.setInterval(note, 1000);
  window.addEventListener('blur', note);
  document.addEventListener('visibilitychange', note);
  window.addEventListener('pagehide', clear);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('blur', note);
    document.removeEventListener('visibilitychange', note);
    window.removeEventListener('pagehide', clear);
    clear();
  };
}

/** The scene in which the last page ended without a word. Takes the note away, so that it is told once. */
export async function interruptedScene(): Promise<{ stage: string; seconds: number } | undefined> {
  let note: SceneNote | null = null;
  try {
    note = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SceneNote | null;
    localStorage.removeItem(KEY);
  } catch { /* As above. */ }
  if (!note || Date.now() - note.last > FRESH_MS) return;
  // Another window that is still in the scene writes its note again within a second.
  const alive = await new Promise<boolean>((resolve) => {
    window.addEventListener('storage', ({ key, newValue }) => { if (key === KEY && newValue) resolve(true); });
    window.setTimeout(resolve, 3000, false);
  });
  return alive ? undefined : { stage: note.stage, seconds: Math.round((note.last - note.start) / 1000) };
}
