export const APP_LANGUAGES = ['en', 'zh'] as const;

export type AppLanguage = (typeof APP_LANGUAGES)[number];

export function isAppLanguage(value: string): value is AppLanguage {
  return APP_LANGUAGES.some((language) => language === value);
}

export function normalizeAppLanguage(value: string | null | undefined): AppLanguage {
  if (!value) return 'en';
  if (value.startsWith('zh')) return 'zh';
  return isAppLanguage(value) ? value : 'en';
}
