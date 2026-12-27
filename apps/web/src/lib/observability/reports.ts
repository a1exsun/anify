// Error reports of the page. main.tsx imports this file first, so that it also hears what the files after it throw.
import { interruptedScene } from './sceneRecord';

type Sentry = typeof import('./sentry');

let sentry: Promise<Sentry> | undefined;

function send(report: (sentry: Sentry) => unknown): void {
  // A build without an address drops the import, and with it the file of Sentry.
  if (import.meta.env.VITE_SENTRY_DSN) {
    sentry ??= import('./sentry');
    sentry.then(report, () => {
      sentry = undefined;
      window.setTimeout(send, 30_000, report);
    });
  }
}

export function reportError(error: unknown, handled = true): void {
  send(({ captureException }) => captureException(error, { mechanism: { type: 'generic', handled } }));
}

export function reportSceneFailure(code: string, stage: string): void {
  send(({ captureMessage }) => captureMessage(`Scene failed: ${code}`, { level: 'error', tags: { stage } }));
}

/** Android names the model and the version only here. iOS never tells the model, so the size of the screen has to do. */
async function device(): Promise<string | undefined> {
  const { userAgentData } = navigator as { userAgentData?: { getHighEntropyValues: (names: string[]) => Promise<{ model?: string; platform?: string; platformVersion?: string }> } };
  const values = await userAgentData?.getHighEntropyValues(['model', 'platformVersion']).catch(() => undefined);
  return values && [values.model, values.platform, values.platformVersion].filter(Boolean).join(' ');
}

if (import.meta.env.VITE_SENTRY_DSN) {
  window.addEventListener('error', ({ error }) => { if (error != null) reportError(error, false); });
  window.addEventListener('unhandledrejection', ({ reason }) => { if (reason != null) reportError(reason, false); });
  // Later than the first page, which it would delay. An error loads it at once.
  window.addEventListener('load', () => window.setTimeout(send, 3000, () => {}));
  void interruptedScene().then(async (scene) => {
    if (!scene) return;
    const screen = `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`;
    const tags = { stage: scene.stage, seconds: scene.seconds, screen, device: await device() };
    send(({ captureMessage }) => captureMessage(`Page interrupted in the scene: ${scene.stage}`, { level: 'fatal', tags }));
  });
}
