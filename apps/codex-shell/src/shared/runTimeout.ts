/** A thinking model of a player can take minutes for each of the several questions of a turn. */
const OWN_MODEL_RUN_TIMEOUT_MS = 600_000;

/** The time that a run with the model of the player gets on top of the configured limit. */
export function extraRunTimeMs({ ownModel }: { ownModel: boolean }, configuredMs: number): number {
  return ownModel ? Math.max(0, OWN_MODEL_RUN_TIMEOUT_MS - configuredMs) : 0;
}

export function configuredRunTimeoutMs(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 270_000;
  const timeout = Number(value);
  if (!Number.isInteger(timeout) || timeout <= 0 || timeout > 840_000) {
    throw new Error("ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS must be an integer from 1 to 840000.");
  }
  return timeout;
}
