const SERVICE_WORKER_URL = '/sw.js';
const SERVICE_WORKER_UPDATE_INTERVAL_MS = 60_000;

function reportRegistrationError(error: unknown): void {
  console.error('[ServiceWorker] Registration failed:', error);
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  let controllerSeen = navigator.serviceWorker.controller !== null;
  let reloadStarted = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!controllerSeen) {
      controllerSeen = true;
      return;
    }
    if (reloadStarted) return;

    reloadStarted = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' })
      .then((registration) => {
        window.setInterval(() => {
          void registration.update().catch(reportRegistrationError);
        }, SERVICE_WORKER_UPDATE_INTERVAL_MS);
      })
      .catch(reportRegistrationError);
  });
}
