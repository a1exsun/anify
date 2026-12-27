import { create } from 'zustand';

import { useSettingsStore } from './settingsStore';

/** The browser refused to play before the first touch of this visit. The setting stays on, but every control shows off, and one touch plays. */
const useBlocked = create(() => false);

export const reportSoundBlocked = () => useBlocked.setState(true, true);

export function useSound(): boolean {
  const enabled = useSettingsStore((state) => state.soundEnabled);
  return !useBlocked() && enabled;
}

export function setSound(on: boolean): void {
  useBlocked.setState(false, true);
  useSettingsStore.getState().setSoundEnabled(on);
}
