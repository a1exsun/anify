import { useGlobalRequestErrorStore } from "../stores/globalRequestErrorStore.ts";

interface ReportGlobalRequestErrorOptions {
  endpoint?: string;
  fingerprint?: string;
  retry?: (() => void | Promise<void>) | undefined;
  status?: number;
}

export function reportGlobalRequestError(
  error: unknown,
  options: ReportGlobalRequestErrorOptions = {},
): string {
  const detail = error instanceof Error ? error.message : String(error);
  const errorStatus = error instanceof Error && "status" in error ? error.status : undefined;
  const status = options.status ?? (
    typeof errorStatus === "number" && Number.isInteger(errorStatus) && errorStatus >= 400 && errorStatus <= 599
      ? errorStatus
      : undefined
  );
  useGlobalRequestErrorStore.getState().report({
    detail,
    endpoint: options.endpoint,
    fingerprint: options.fingerprint,
    retry: options.retry,
    status,
  });
  return detail;
}
