export function configuredRunTimeoutMs(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 270_000;
  const timeout = Number(value);
  if (!Number.isInteger(timeout) || timeout <= 0 || timeout > 840_000) {
    throw new Error("ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS must be an integer from 1 to 840000.");
  }
  return timeout;
}
