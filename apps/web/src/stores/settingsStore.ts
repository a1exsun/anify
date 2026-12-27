import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { normalizeAppLanguage } from '../i18n/types.ts';

export type Theme = 'dark' | 'light' | 'auto';
export type Language = 'en' | 'zh';

interface DisplaySettings {
  theme: Theme;
  language: Language;
}

interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
}

interface GameSettings {
  nsfwEnabled: boolean;
}

interface SettingsState {
  display: DisplaySettings;
  audio: AudioSettings;
  game: GameSettings;
  /** The music and the sounds of the apartment. Nothing sounds before the player turns it on. */
  soundEnabled: boolean;
  /** Runs ask for fixed replies instead of a model. */
  debugMode: boolean;
  /** The stored language came from the save of the signed-in player, so a page may show before the save is read again. */
  languageFromSave: boolean;
}

interface SettingsActions {
  updateDisplay: (settings: Partial<DisplaySettings>) => void;
  updateAudio: (settings: Partial<AudioSettings>) => void;
  updateGame: (settings: Partial<GameSettings>) => void;
  setSoundEnabled: (soundEnabled: boolean) => void;
  setDebugMode: (debugMode: boolean) => void;
  resetSettings: () => void;
}

type SettingsStore = SettingsState & SettingsActions;

const defaultSettings: SettingsState = {
  display: {
    theme: 'light',
    // Until the player chooses one.
    language: normalizeAppLanguage(navigator.language),
  },
  audio: {
    masterVolume: 80,
    musicVolume: 70,
  },
  game: {
    nsfwEnabled: false,
  },
  soundEnabled: false,
  debugMode: false,
  languageFromSave: false,
};

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaultSettings,

      updateDisplay: (settings) =>
        set((state) => ({
          display: { ...state.display, ...settings },
        })),

      updateAudio: (settings) =>
        set((state) => ({
          audio: { ...state.audio, ...settings },
        })),

      updateGame: (settings) =>
        set((state) => ({
          game: { ...state.game, ...settings },
        })),

      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),

      setDebugMode: (debugMode) => set({ debugMode }),

      // The language and R18 belong to the save, and only a world reset changes them.
      resetSettings: () => set(({ display, game, languageFromSave }) => ({
        ...defaultSettings,
        display: { ...defaultSettings.display, language: display.language },
        game,
        languageFromSave,
      })),
    }),
    {
      name: 'anify-settings',
    }
  )
);
