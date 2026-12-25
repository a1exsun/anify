import type { AppLanguage } from '../../i18n/types.ts';

const PUBLIC_RUN_FAILURE_MESSAGES: Record<string, Record<AppLanguage, string>> = {
  RUN_PROVIDER_UNAVAILABLE: { en: "AI service is temporarily unavailable. Please retry.", zh: "AI 服务暂时不可用，请重试。" },
  RUN_TIMEOUT: { en: "AI response timed out. Please retry.", zh: "AI 响应超时，请重试。" },
  RUN_EXECUTION_FAILED: { en: "AI response failed. Please retry.", zh: "AI 响应失败，请重试。" },
  RUN_CANCELLED: { en: "AI response was cancelled.", zh: "AI 响应已取消。" },
  RUN_INTERRUPTED: { en: "AI response was interrupted. Retry to resume the conversation.", zh: "AI 响应已中断，请重试以恢复会话。" },
};

export function publicCodexRunFailureMessage(error: string, language: AppLanguage): string {
  // Shell has more codes than texts; a code is never shown.
  const known = PUBLIC_RUN_FAILURE_MESSAGES[error] ?? (/^[A-Z]+(_[A-Z]+)+$/u.test(error) ? PUBLIC_RUN_FAILURE_MESSAGES.RUN_EXECUTION_FAILED : undefined);
  return known?.[language] ?? error;
}

export function formatCodexRunFailure(partialText: string, error: string, language: AppLanguage): string {
  return [partialText.trim(), publicCodexRunFailureMessage(error, language)].filter(Boolean).join("\n\n");
}
