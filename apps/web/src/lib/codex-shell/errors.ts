import { resources } from '../../i18n/resources/index.ts';
import type { AppLanguage } from '../../i18n/types.ts';

export function publicCodexRunFailureMessage(error: string, language: AppLanguage): string {
  const messages: Record<string, string> = resources[language].translation.chatSystem.runFailure;
  // Shell has more codes than texts; a code is never shown.
  return messages[error] ?? (/^[A-Z]+(_[A-Z]+)+$/u.test(error) ? messages.RUN_EXECUTION_FAILED : error);
}

export function formatCodexRunFailure(partialText: string, error: string, language: AppLanguage): string {
  return [partialText.trim(), publicCodexRunFailureMessage(error, language)].filter(Boolean).join("\n\n");
}
