import type { SceneKey } from './bridge.ts';

/** The gamepad, and Escape, in the panel that covers the scene. */
export function panelKey(key: SceneKey): void {
  const panel = [...document.querySelectorAll('[data-panel]')].at(-1);
  if (!panel) return;
  if (key === 'back') return panel.querySelector<HTMLElement>('[data-panel-close]')?.click();
  const buttons = [...panel.querySelectorAll<HTMLElement>('button:enabled, select:enabled')];
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  if (key === 'press' && at >= 0) return buttons[at].click();
  const step = key === 'previous' ? -1 : 1;
  // Shown also when the last input was the mouse.
  buttons.at(at < 0 ? 0 : (at + step) % buttons.length)?.focus({ focusVisible: true } as FocusOptions);
}
