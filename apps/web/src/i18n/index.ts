import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { defaultLanguage, resources } from './resources/index.ts';
import { normalizeAppLanguage } from './types.ts';

function getPersistedLanguage(): string {
  try {
    const stored = localStorage.getItem('anify-settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed.state?.display?.language) {
        return parsed.state.display.language;
      }
    }
  } catch {
    // ignore parse errors
  }
  // The login of the Codex plugin opens this page in browsers that may never have seen Anify.
  if (window.location.pathname === '/authorize') return normalizeAppLanguage(navigator.language);
  return defaultLanguage;
}

if (!i18n.isInitialized) {
  void i18n
    .use(initReactI18next)
    .init({
      resources,
      lng: getPersistedLanguage(),
      fallbackLng: defaultLanguage,
      interpolation: {
        escapeValue: false,
      },
      returnNull: false,
    });
}

export default i18n;
