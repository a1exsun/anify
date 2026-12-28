const CHAT_PATH = "/api/v1/chat/completions";
/** Saved with every session and compared when it resumes, so another value would refuse all saved sessions. */
export const GATEWAY_PROVIDER = "oiy";

/** Exists only inside the container network, where the Worker answers for it with what the page of the player sends. */
export const PHONE_HOST = "phone.model";

export type ModelGateway = { host: string; endpoint: string; model: string };

/** Without an address, whether empty or still the placeholder of wrangler.jsonc, only debug runs work. */
export function hasModelGateway(env: { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL?: string }): boolean {
  return !["", "${MODEL_GATEWAY_URL}"].includes(env.ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL ?? "");
}

/** Worker and Container read the same two settings. Neither has a default, so a malformed one stops Preview. */
export function modelGateway(env: { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL?: string; ANIFY_CODEX_SHELL_MODEL?: string }): ModelGateway {
  const origin = env.ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL ?? "";
  const url = URL.canParse(origin) ? new URL(origin) : undefined;
  if (url?.protocol !== "https:" || url.port || url.origin !== origin) {
    throw new Error("ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL must be an HTTPS origin such as https://gateway.example.");
  }
  const model = env.ANIFY_CODEX_SHELL_MODEL?.trim();
  if (!model) throw new Error("ANIFY_CODEX_SHELL_MODEL is required.");
  return { host: url.hostname, endpoint: `${origin}${CHAT_PATH}`, model };
}
