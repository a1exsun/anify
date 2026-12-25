import { useTranslation } from 'react-i18next';

import i18n from './index';
import { normalizeAppLanguage, type AppLanguage } from './types';
import { useSettingsStore } from '@/stores/settingsStore';

export function useAppI18n() {
  const { t, i18n: runtimeI18n } = useTranslation();
  const language = normalizeAppLanguage(runtimeI18n.resolvedLanguage ?? runtimeI18n.language);

  const setLanguage = async (nextLanguage: AppLanguage) => {
    await i18n.changeLanguage(nextLanguage);
    useSettingsStore.getState().updateDisplay({ language: nextLanguage });
  };

  return {
    t,
    language,
    setLanguage,
  };
}
