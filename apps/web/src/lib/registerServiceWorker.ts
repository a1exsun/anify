const SERVICE_WORKER_URL = '/sw.js';
const SERVICE_WORKER_UPDATE_INTERVAL_MS = 60_000;

function reportRegistrationError(error: unknown): void {
  console.error('[ServiceWorker] Registration failed:', error);
}

type TextField = HTMLInputElement | HTMLTextAreaElement;
const TEXT_FIELD = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file])';

/** Every field the player has typed in, with the page it belongs to. */
const typedFields = new Map<TextField, string>();

function rememberTypedField({ target }: Event): void {
  for (const [field, pathname] of typedFields) if (!isInUse(field, pathname)) typedFields.delete(field);
  if (target instanceof Element && target.matches(TEXT_FIELD)) typedFields.set(target as TextField, window.location.pathname);
}

function isInUse(field: TextField, pathname: string): boolean {
  // A field may leave its text to the page, as the name in the settings does until it is saved.
  if (!field.isConnected) return field.value !== '' && window.location.pathname === pathname;
  // A chat empties its field once the message is accepted, and keeps it locked until the reply is there.
  return field.disabled || field.value !== '';
}

/** Reloads now, or as soon as nothing the player typed would be lost. */
function reloadWithoutLosingText(): void {
  const reload = () => {
    if ([...typedFields].some(([field, pathname]) => isInUse(field, pathname))) return;
    observer.disconnect();
    window.location.reload();
  };
  // React writes the value of a field to its attribute too, so changes made by the page are seen without a timer.
  const observer = new MutationObserver(reload);
  observer.observe(document, { attributeFilter: ['disabled', 'value'], childList: true, subtree: true });
  document.addEventListener('input', reload);
  reload();
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  document.addEventListener('input', rememberTypedField, { capture: true });

  let controllerSeen = navigator.serviceWorker.controller !== null;
  let reloadStarted = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!controllerSeen) {
      controllerSeen = true;
      return;
    }
    if (reloadStarted) return;

    reloadStarted = true;
    reloadWithoutLosingText();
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
