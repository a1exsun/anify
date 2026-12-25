const OIY_CHAT_PATH = "/api/v1/chat/completions";
export const OIY_PROVIDER = "oiy";

export type OiyGateway = { host: string; endpoint: string; model: string };

/** Unknown values fail closed so a typo can never fall back to another provider. */
export function isOiyGateway(value: unknown): boolean {
  if (value === undefined || value === "") return false;
  if (value !== "oiy") throw new Error("ANIFY_CODEX_SHELL_MODEL_GATEWAY must be oiy or unset.");
  return true;
}

/** Worker and Container read the same two settings. Neither has a default, so a missing one stops Preview. */
export function oiyGateway(env: { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL?: string; ANIFY_CODEX_SHELL_MODEL?: string }): OiyGateway {
  const origin = env.ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL ?? "";
  const url = URL.canParse(origin) ? new URL(origin) : undefined;
  if (url?.protocol !== "https:" || url.port || url.origin !== origin) {
    throw new Error("ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL must be an HTTPS origin such as https://gateway.example.");
  }
  const model = env.ANIFY_CODEX_SHELL_MODEL?.trim();
  if (!model) throw new Error("ANIFY_CODEX_SHELL_MODEL is required.");
  return { host: url.hostname, endpoint: `${origin}${OIY_CHAT_PATH}`, model };
}
