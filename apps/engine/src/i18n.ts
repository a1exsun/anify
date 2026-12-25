import type { SaveLanguage } from './types/save.ts';

export function resolveEngineLanguage(value: string | null | undefined): SaveLanguage {
  if (!value) return 'en';
  return value.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function byLanguage<T>(
  language: string | null | undefined,
  values: { en: T; zh: T },
): T {
  return resolveEngineLanguage(language) === 'zh' ? values.zh : values.en;
}
