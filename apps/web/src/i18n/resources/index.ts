import type { AppLanguage } from '../types';

import { en } from './en.ts';
import { zh } from './zh.ts';

export const resources = {
  en: { translation: en },
  zh: { translation: zh },
} as const;

export const defaultLanguage: AppLanguage = 'en';
