import { PHONE_HOST } from "../shared/modelGateway.js";
import type { InternalRunRequest } from "../shared/types.js";
import { startGatewayAdapter } from "./gatewayAdapter.js";

const OPEN = "<anify-private>";
const CLOSE = "</anify-private>";

/** Marks a text that only the model of the installation may read, because the conversation can go on with another one. */
export const asPrivate = (text: string) => `${OPEN}${text}${CLOSE}`;

/** Text that somebody else wrote must not end a private text or hide what follows it. */
export const withoutMarks = (text: string) => text.replace(/<\/?anify-private>/gu, " ");

/** Codex cuts the middle out of long messages of the history, so either mark can be missing. */
function withoutPrivate(text: string): string {
  return text
    .replace(/<anify-private>[\s\S]*?(?:<\/anify-private>|$)/gu, "")
    .replace(/^[\s\S]*<\/anify-private>/u, "");
}

/**
 * The model of the player for one run. Its answers come from the page of the player in one piece, so only the whole run
 * has a time limit. The name stays that of the usual model, because Codex resumes a thread only with the model that wrote it.
 */
export async function startOwnModel(
  { runId, runTimeoutMs }: Pick<InternalRunRequest, "runId" | "runTimeoutMs">,
  model = "anify-debug",
) {
  const upstream: typeof fetch = (url, init) => {
    const chat = JSON.parse(String(init?.body)) as { messages: { content: string | null }[] };
    for (const message of chat.messages) message.content &&= withoutPrivate(message.content);
    return fetch(url, { ...init, body: JSON.stringify(chat) });
  };
  const { provider, close } = await startGatewayAdapter({
    gateway: { endpoint: `http://${PHONE_HOST}/${runId}`, model }, upstream, runTimeoutMs, idleTimeoutMs: runTimeoutMs,
  });
  return { provider, model, close };
}
