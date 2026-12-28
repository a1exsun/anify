import { resources } from '../../i18n/resources/index.ts';
import type { FailureReason } from '../../create/failure.ts';
import type { AppLanguage } from '../../i18n/types.ts';

/** Shell names no error for a cancelled run. */
export function codexRunError(run: { status: string; error?: string | null }): string {
  return run.error ?? (run.status === "cancelled" ? "RUN_CANCELLED" : "RUN_EXECUTION_FAILED");
}

export function publicCodexRunFailureMessage(error: string, language: AppLanguage): string {
  const messages: Record<string, string> = resources[language].translation.chatSystem.runFailure;
  // Shell has more codes than texts; a code is never shown.
  return messages[error] ?? (/^[A-Z]+(_[A-Z]+)+$/u.test(error) ? messages.RUN_EXECUTION_FAILED : error);
}

/** Why the player's own service gave no answer, in the words of the creation page. */
export const ownModelFailureMessage = (reason: FailureReason, language: AppLanguage): string => resources[language].translation.create.failure[reason];

export function formatCodexRunFailure(partialText: string, error: string, language: AppLanguage): string {
  return [partialText.trim(), publicCodexRunFailureMessage(error, language)].filter(Boolean).join("\n\n");
}
