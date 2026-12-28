import type { OutboundHandlerContext } from "@cloudflare/containers";
import type { WorkerEnv } from "./env.js";

/** Hands a model question of a container to the Durable Object of the same container, which waits for the page of the player. */
export async function phoneEgress(request: Request, env: WorkerEnv, { containerId }: Pick<OutboundHandlerContext, "containerId">): Promise<Response> {
  const runId = new URL(request.url).pathname.slice(1);
  if (request.method !== "POST" || !runId) return new Response("Forbidden", { status: 403 });
  return env.CODEX_SHELL.get(env.CODEX_SHELL.idFromString(containerId)).askPhone(runId, await request.text());
}
