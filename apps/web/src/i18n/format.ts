import i18n from './index';
import { normalizeAppLanguage } from './types';

function resolveLocale(language?: string): string {
  const normalized = normalizeAppLanguage(language ?? i18n.language);
  return normalized === 'zh' ? 'zh-CN' : 'en-US';
}

export function formatDate(
  value: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  language?: string,
): string {
  return new Date(value).toLocaleDateString(resolveLocale(language), options);
}

export function formatTime(
  value: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  language?: string,
): string {
  return new Date(value).toLocaleTimeString(resolveLocale(language), options);
}

export function formatDateTime(
  value: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  language?: string,
): string {
  return new Date(value).toLocaleString(resolveLocale(language), options);
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  language?: string,
): string {
  return new Intl.NumberFormat(resolveLocale(language), options).format(value);
}
